#!/usr/bin/env python3
"""EVERY SETUP GUIDE NAMES THE VENUEPLAY TV APP (Dean, 31 Oct 2026).

"we need to add in all of our set up instructions. If you have a TV with a Google play store you
can download our app... It's called VenuePlay TV." The Android TV / Google TV app is live on Google
Play (au.com.venueplay.tv) and pairs by the six-character screen code. So every place that tells a
venue how to set up its TV carries one line, word for word:

    Got a TV with Google Play? Download the venueplay TV app and put in your screen code.
    Otherwise open venueplay.com.au/tv in the TV's web browser.

  - NOT the four emails a new venue gets (welcome, welcome-group, welcome-hq, venue-onboarding) any more.
    Dean, 5 Nov 2026 evening: "Keep it simple: NO Google Play / app detail in the setup steps, and no
    differing button instructions per screen." Their steps are sign in, add hosts, then "Go to
    venueplay.com.au/tv on each venue's screen and enter that venue's six-character screen code", and this
    suite holds them to that and to no Google Play anywhere in them
  - the venue Help FAQ "Setting up the TV" (venueplay/data/help-faq.json, what /help and the console
    Help panel fall back on), as its first line, with every word migration 120 wrote after it
  - migration 131, which wrote the line live with "VenuePlay TV app" (run 31 Oct): one update of
    that row, guarded on the words 120 wrote, so it lands on the live row instead of matching nothing
  - migration 138, which lowercases the name in it (Dean, 1 Nov 2026): one update of that row, the
    JSON's words exactly, guarded on the words 131 wrote
  - the setup guide's TV step (vp-firstrun.js) is RUN, not read, in tools/test-prospect-welcome-v2.js

Run from the repo root:  python3 tools/tv-app-setup-line.test.py
"""
import importlib.util, io, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = ran = 0


def check(name, ok, saw=None):
    global fails, ran
    ran += 1
    print(('  ok   ' if ok else '  FAIL ') + name + ('' if ok or saw is None else '   saw: ' + json.dumps(saw, default=str)[:300]))
    if not ok:
        fails += 1


def read(rel):
    with io.open(os.path.join(ROOT, rel), encoding='utf-8', errors='replace') as f:
        return f.read()


LINE = ("Got a TV with Google Play? Download the venueplay TV app and put in your screen code. "
        "Otherwise open venueplay.com.au/tv in the TV's web browser.")
PLAY = 'https://play.google.com/store/apps/details?id=au.com.venueplay.tv'
EM_DASH = re.compile(r'[—–]')


def text(html):
    """What a reader sees: no comments, no tags, entities for the apostrophe undone, one space."""
    t = re.sub(r'<!--.*?-->', ' ', html, flags=re.S)
    t = re.sub(r'<[^>]+>', '', t)
    t = t.replace('&#39;', "'").replace('&rsquo;', "'").replace('&gt;', '>').replace('&amp;', '&').replace('&nbsp;', ' ')
    return re.sub(r'\s+', ' ', t).strip()


# ---------------------------------------------------------------- the four emails
# Dean, 5 Nov 2026 evening: three steps in this order, sign in (the TV step needs the screen code the host console
# shows), add hosts, then the TV at venueplay.com.au/tv with the screen code. No Google Play, no app, no per-screen
# buttons. The words of each step are pinned in tools/test-welcome-email-renders.js, which runs the Worker.
TV_STEP = re.compile(r"Put venueplay on (?:your|each|the) TV\. Go to venueplay\.com\.au/tv on (?:your TV's|each venue's|the venue's) screen and enter (?:your|that venue's|its) six-character screen code\.")
for t in ('welcome', 'welcome-group', 'welcome-hq', 'venue-onboarding'):
    s = re.sub(r'<!--.*?-->', ' ', read('venueplay/emails/%s.html' % t), flags=re.S)
    words = text(s)
    if t == 'venue-onboarding':   # Dean, 5 Nov 2026 round 8: an added venue does its hosts first, then signs in, then the TV
        i1, i2, i3 = words.find('1 Add your hosts.'), words.find('2 Sign in on your phone.'), words.find('{{tv_step}} Put venueplay on ')
    else:
        i1, i2, i3 = words.find('1 Sign in on your phone.'), words.find('2 Add '), words.find('3 Put venueplay on ')
    check('email %s: the steps are in Dean\'s order (onboarding: hosts, sign in, TV; the welcomes: sign in, hosts, TV)' % t,
          -1 < i1 < i2 < i3, [i1, i2, i3])
    check('email %s: the TV step is venueplay.com.au/tv and the six-character screen code, linked to the bare /tv' % t,
          bool(TV_STEP.search(words)) and re.search(r'<a href="(?:\{\{tv_url\}\}|https://venueplay\.com\.au/tv)"[^>]*>venueplay\.com\.au/tv</a>', s) is not None, words[i3:i3 + 260])
    check('email %s: no Google Play, no TV app and no per-screen instructions anywhere in it' % t,
          PLAY not in s and not re.search(r'Google Play|Google TV|Android TV|Fire Stick|TV app|laptop on HDMI', words), (re.search(r'.{0,60}(Google|Fire Stick|TV app).{0,60}', words) or [None])[0] if re.search(r'Google|Fire Stick|TV app', words) else None)
    check('email %s: no long dash, and never says a join code appears as a TV step' % t,
          not EM_DASH.search(words) and 'join code appears' not in words and 'Any TV works' not in words, words[:120])
    check('email %s: it points at the in-app guide in one line' % t,
          "When you first sign in, we'll walk you through it." in words or (t == 'venue-onboarding' and "When you first open {{venue_name}}, we'll walk you through it." in words), None)

# ---------------------------------------------------------------- the Help FAQ
# The Help answer is a database row: migration 131 (run 31 Oct) wrote the line with "VenuePlay TV app",
# and migration 138 lowercases it, so the JSON (what the database holds after 138) carries LINE itself.
HELP_LINE = LINE
LINE_131 = LINE.replace('venueplay TV app', 'VenuePlay TV app')
faq = json.loads(read('venueplay/data/help-faq.json'))
tv = [it for it in faq['venue']['items'] if it['q'] == 'Setting up the TV']
answer = tv[0]['a'] if len(tv) == 1 else ''
check('the venue Help answer "Setting up the TV" opens with the app line, on a line of its own',
      answer.startswith(HELP_LINE + '\n'), answer[:200])
check('and it never says roster and has no long dash', bool(answer) and 'roster' not in answer.lower() and not EM_DASH.search(answer))

# ---------------------------------------------------------------- migration 131 writes it live
spec = importlib.util.spec_from_file_location('cmp', os.path.join(ROOT, 'tools', 'check-migrations-parse.py'))
cmp_ = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cmp_)


def quoted(stmt, after):
    m = re.search(after + r"\s*'((?:[^']|'')*)'", stmt, re.I | re.S)
    return m.group(1).replace("''", "'") if m else None


TV_ROW = '67840db0-6bea-52b6-81aa-249e2cf977f8'


def faq_update(rel, row=None):
    """The one update of vp_help_faq in a migration (or, given row, the one update of that row)."""
    if not os.path.isfile(os.path.join(ROOT, rel)):
        return None, 'missing'
    st, fault = cmp_.scan(read(rel))
    ups = [b for _, b in (st or []) if re.match(r'update\s+public\.vp_help_faq\b', b, re.I)]
    if row is not None:
        ups = [b for b in ups if quoted(b, r'where\s+id\s*=') == row]
    return (ups[0] if len(ups) == 1 else None), (fault or (None if len(ups) == 1 else '%d updates' % len(ups)))


M131 = 'venueplay-backend/supabase/venueplay-131-help-faq-tv-app.sql'
M120 = 'venueplay-backend/supabase/venueplay-120-help-faq-tv-window.sql'
up131, f131 = faq_update(M131)
up120, f120 = faq_update(M120)
check('migration 131 exists, reads cleanly through the gate\'s SQL reader, and is one update of vp_help_faq', up131 is not None and f131 is None, f131)
new131 = quoted(up131 or '', r'set\s+answer\s*=')
rid131 = quoted(up131 or '', r'where\s+id\s*=')
guard131 = quoted(up131 or '', r'and\s+answer\s*=')
check('it names the "Setting up the TV" row', rid131 == TV_ROW, rid131)
new120 = quoted(up120 or '', r'set\s+answer\s*=')
check('its guard is the words migration 120 wrote, so it changes the live row instead of silently matching nothing',
      bool(new120) and guard131 == new120, [guard131 and guard131[:80], new120 and new120[:80]])
check('and it only puts the line in front: every word 120 wrote is still there after it',
      bool(new120) and bool(new131) and new131 == LINE_131 + '\n' + new120)

# ---------------------------------------------------------------- migration 138 lowercases the name in it
M138 = 'venueplay-backend/supabase/venueplay-138-help-faq-lowercase-name.sql'
up138, f138 = faq_update(M138, TV_ROW)
check('migration 138 exists, reads cleanly through the gate\'s SQL reader, and updates the "Setting up the TV" row once',
      up138 is not None and f138 is None, f138)
new138 = quoted(up138 or '', r'set\s+answer\s*=')
guard138 = quoted(up138 or '', r'and\s+answer\s*=')
check('the words it writes are the JSON\'s, word for word, line breaks included', bool(answer) and new138 == answer,
      [new138 and new138[:80], answer[:80]])
check('its guard is the words migration 131 wrote, so it changes the live row instead of silently matching nothing',
      bool(new131) and guard138 == new131, [guard138 and guard138[:80], new131 and new131[:80]])
check('and it changes only the name: 131\'s words with "VenuePlay TV app" in lowercase, nothing else',
      bool(new131) and bool(new138) and new138 == new131.replace(LINE_131, LINE, 1) and new138 != new131)

# ---------------------------------------------------------------- the how-it-works pages and the marketing
# Dean, 31 Oct 2026: "We also need to add Google play store app thing into all of our how do we play it?
# Guides and our marketing too." The short form, wherever a page tells a venue how the game gets on its TV.
SHORT = 'Got a TV with Google Play? Get the venueplay TV app, then put in your screen code.'


def linked(html):
    m = re.search(r'<a\s[^>]*href="([^"]+)"[^>]*>\s*venueplay TV app\s*</a>', html)
    return m.group(1) if m else None


for page in ('index', 'nsw'):
    s = re.sub(r'<!--.*?-->', ' ', read('venueplay/%s.html' % page), flags=re.S)
    tick = re.search(r'<strong>Plays on any screen</strong><span>(.*?)</span></div></li>', s, re.S)
    tw = text(tick.group(1)) if tick else ''
    check('%s.html "Plays on any screen" names the VenuePlay TV app, linked to its Google Play page' % page,
          SHORT in tw and linked(tick.group(1)) == PLAY, [tw[:200], tick and linked(tick.group(1))])
    faq_a = re.search(r'<summary>What do I need to run it\?<span class="pm"></span></summary><div class="a">(.*?)</div></details>', s, re.S)
    fw = text(faq_a.group(1)) if faq_a else ''
    check('%s.html FAQ "What do I need to run it?" names the VenuePlay TV app, linked, and keeps its own words' % page,
          SHORT in fw and linked(faq_a.group(1)) == PLAY and fw.startswith('A screen, an internet connection') and 'Players bring their own phones' in fw,
          fw[:240])

for lb in ('leave-behind', 'leave-behind-club', 'leave-behind-pub', 'leave-behind-rsl'):
    s = re.sub(r'<!--.*?-->', ' ', read('venueplay/%s.html' % lb), flags=re.S)
    li = re.search(r"<div>It <strong>plays on the screen you've already got</strong>(.*?)</div></li>", s, re.S)
    lw = text(li.group(1)) if li else ''
    check('printed handout %s: "plays on the screen you\'ve already got" goes on to name the VenuePlay TV app' % lb,
          lw.endswith(SHORT) and 'all included.' in lw, lw[-160:])

tr = read('venueplay/training.html')
cap = re.search(r'cap:"The venue TV is opened once at venueplay.com.au/tv[^"]*"', tr)
check('the training walkthrough\'s TV caption names the VenuePlay TV app',
      bool(cap) and SHORT in cap.group(0), cap and cap.group(0)[:200])

bh = re.sub(r'<!--.*?-->', ' ', read('venueplay/app/billing.html'), flags=re.S)
note = re.search(r'<p class="note"[^>]*>What your TV shows between games(.*?)</p>', bh, re.S)   # Dean, 6 Nov 2026: the note cut to its short form
nw = text(note.group(1)) if note else ''
check('the Account page\'s TV note (where the TV link is) names the VenuePlay TV app, linked to its Google Play page',
      SHORT in nw and bool(note) and linked(note.group(1)) == PLAY, [nw[-200:], note and linked(note.group(1))])

ll = read('venueplay/llms.txt')
check('llms.txt (what AI search reads about VenuePlay) names the VenuePlay TV app and its Google Play page',
      re.search(r'^- Got a TV with Google Play\? Get the venueplay TV app \(' + re.escape(PLAY) + r'\), then put in your screen code\.$', ll, re.M) is not None)

# ---------------------------------------------------------------- the onboarding email, to the OWNER (Dean, 5 Nov 2026)
# Not a forward-on guide any more ("who's sending it? hosts get a text message"): the venue is set up, add
# hosts in Account > People, the TV steps, the help line. No screen-link box, no home page, no /tv?slug.
ob_raw = read('venueplay/emails/venue-onboarding.html')
ob = re.sub(r'<!--.*?-->', ' ', ob_raw, flags=re.S)
obt = text(ob)
# The hosts step says what really happens (Dean, 5 Nov 2026: "is not true anymore"): vpbAddHost texts the host the
# sign-in ADDRESS, venueplay.com.au/app, and they sign in with their own mobile. There is no personal link.
check('the venue onboarding email says "Your new venue is set up" and tells the owner to add hosts in Account > People, ticked per venue, texted where to sign in, signing in with their own mobile',
      'Your new venue is set up' in obt and "Add your hosts. In Account > People, add each host's name and mobile and tick the venues they run, {{venue_name}} included. We text them where to sign in, and they sign in with their own mobile." in obt
      and 'own sign-in link' not in obt and 'sign up for' not in obt, obt[:700])
sms = re.search(r"const message =\s*venue \+ ' has set you up on venueplay\. To sign in visit ' \+ site \+ '/app\.' \+ tv \+ ' Need help\? Call 07 5228 3667\.';", read('venueplay-backend/worker/venueplay-api-FULL.js'))
check('...which is what the host\'s text really says: "<venue> has set you up on venueplay. To sign in visit venueplay.com.au/app."', sms is not None)
check('the venue onboarding email has no "Ready to forward" banner and no "send it straight on" words',
      not re.search(r'Ready to forward|straight on to whoever|forward this on', obt, re.I) and 'forwardable' not in ob.lower(), obt[:300])
check('the venue onboarding email has no screen-link box, no {{tv_url}} (not even in its notes), no "home page" and no /tv?slug',
      '{{tv_url}}' not in ob_raw and 'screen link' not in obt.lower() and 'home page' not in obt and '/tv?' not in ob_raw, obt[-500:])
# Dean, 5 Nov 2026 round 4: the TV step ends on the full-screen line; nothing about the join code there at all.
check('the venue onboarding email\'s TV step ends on the full-screen line and says nothing about a join code',
      "enter its six-character screen code. Keep it full screen with nothing covering it, or the TV can fall behind. Open the host console" in obt and 'join code' not in obt, obt[-700:])

print('')
print(('%d FAILED, %d run' % (fails, ran)) if fails else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if fails else 0)
