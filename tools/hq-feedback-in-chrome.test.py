#!/usr/bin/env python3
"""HQ > SUPPORT > FEEDBACK, IN THE REAL PAGE, AT PHONE WIDTH, AGAINST THE REAL BILLING WORKER (INBOX 936, 27 Nov 2026).

Dean: "I've submitted feedback in games, where's that?" Opens the REAL hq.html in headless Chrome at 390 px
(tools/browser-rig/admin_site.py, signed in as an HQ admin) with the REAL Worker behind it: its POST /admin/feedback runs on a
fake database seeded with three players' notes this month (one that is an <img> tag and wants a reply, with help desk ticket
1042; one 300 letters with no spaces; one plain) and a rating with no words. Checks the Feedback tab is in Support, the notes
draw newest first with venue, game, rating, tags and words, the reply links to #help-1042, a player's words are text, the page
fits 390 px with no sideways scroll and 44 px taps, the venue filter works, the empty state is one plain line, there is no
script error and no email on the page, and the route refuses a request with no login.

Takes the heavy lock first (VP_WAIT_LOCK seconds to wait). Shots: --shots DIR.     python3 tools/hq-feedback-in-chrome.test.py [--shots DIR]
"""
import argparse, os, sys, time, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import gatelib  # noqa: E402
import admin_site, hq_scenario  # noqa: E402
from hq_scenario import TUGUN, DEEP  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--shots')
A = ap.parse_args()
PASS, FAIL = [0], [0]
if not gatelib.hold_lock_or_refuse('hq-feedback-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
    print('REFUSED: another live Chrome run holds /tmp/vp-heavy.lock')
    sys.exit(3)


def ok(label, good, detail=''):
    if good:
        PASS[0] += 1
        print('  ok   %s' % label)
    else:
        FAIL[0] += 1
        print('  FAIL %s%s' % (label, ('  (%s)' % (str(detail)[:400],)) if detail != '' else ''))


# THIS month in Brisbane (UTC+10, no daylight saving), because the page opens on it. The rows sit on fixed days of it
# (the 10th and 12th at 09:00 UTC, 7 pm there), never "minutes ago", so a run just after midnight on the 1st is the same run.
BRIS = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=10)
MONTH = BRIS.strftime('%Y-%m')
def at(day, hh, mm=0):
    return '%s-%02dT%02d:%02d:00.000Z' % (MONTH, day, hh, mm)

XSS = '<img src=x onerror="window.__xss=1">'
LONG = 'x' * 300
T1 = '00000000-0000-4000-8000-00000000c936'
S = admin_site.Site(fonts=bool(A.shots), extra_db=hq_scenario.extra_db(), live_tables=['vp_admin_audit'])
hq_scenario.seed(S)
S.W.seed('vp_help_tickets', [{'id': T1, 'ticket_no': 1042, 'brand': 'venueplay', 'status': 'new', 'priority': 'normal', 'category': 'patron_support',
                              'channel': 'patron_form', 'subject': 'Your feedback about venueplay at Tugun Bowls Club', 'message': 'Feedback after musical bingo.',
                              'contact_email': 'sam@example.com', 'contact_name': 'Sam Kowalski', 'venue_id': TUGUN, 'created_at': at(12, 9, 3)}])
S.W.seed('vp_game_feedback', [
    {'id': 'f-1', 'venue_id': DEEP, 'session_id': None, 'game_id': None, 'format': 'trivia', 'source': 'player', 'rating': 3, 'created_at': at(10, 9)},
    {'id': 'f-2', 'venue_id': TUGUN, 'session_id': None, 'game_id': None, 'format': 'musical', 'source': 'player', 'rating': 1, 'created_at': at(12, 9)},
    {'id': 'f-3', 'venue_id': DEEP, 'session_id': None, 'game_id': None, 'format': 'bingo', 'source': 'player', 'rating': 2, 'created_at': at(12, 10)},
    {'id': 'f-4', 'venue_id': DEEP, 'session_id': None, 'game_id': None, 'format': 'bingo', 'source': 'player', 'rating': 3, 'created_at': at(12, 11)},
])
S.W.seed('vp_feedback_notes', [
    {'id': 'n-1', 'feedback_id': 'f-1', 'venue_id': DEEP, 'session_id': None, 'game_id': None, 'format': 'trivia', 'rating': 3, 'tags': ['host'],
     'note': 'Loved the host', 'wants_reply': False, 'ticket_id': None, 'created_at': at(10, 9, 1)},
    {'id': 'n-2', 'feedback_id': 'f-2', 'venue_id': TUGUN, 'session_id': None, 'game_id': None, 'format': 'musical', 'rating': 1, 'tags': ['too_slow', 'screen'],
     'note': XSS, 'wants_reply': True, 'ticket_id': T1, 'created_at': at(12, 9, 2)},
    {'id': 'n-3', 'feedback_id': 'f-3', 'venue_id': DEEP, 'session_id': None, 'game_id': None, 'format': 'bingo', 'rating': 2, 'tags': ['faster'],
     'note': LONG, 'wants_reply': False, 'ticket_id': None, 'created_at': at(12, 10, 1)},
])
PRE = 'window.__errs=[];window.addEventListener("error",function(e){window.__errs.push(String(e.message))});'


def js(sid, e):
    return S.js(sid, e)


def shot(sid, name):
    if A.shots:
        os.makedirs(A.shots, exist_ok=True)
        S.shot(sid, os.path.join(A.shots, name + '.png'), full=True)


def cards(sid):
    return js(sid, '[].map.call(document.querySelectorAll("#fbList [data-fbnote]"), function(c){return c.innerText;})') or []


try:
    print('\nThe route, with no login')
    r = S.W.ask('POST', '/admin/feedback', {'month': MONTH}, {})
    ok('POST /admin/feedback with no login is refused (401) and returns no notes', r.get('status') == 401 and 'notes' not in (r.get('body') or {}), r)

    print('\nThe tab, on a phone (390)')
    tid, sid = S.open('/app/hq.html?as=admin', 390, 844, True, PRE)
    S.until(sid, 'document.querySelectorAll("#venueRows tr").length > 0', 25)
    js(sid, '(function(){var g=document.querySelector(\'#hqGroups button[data-group="support"]\'); if(g) g.click(); return !!g;})()')
    time.sleep(0.4)
    ok('Support shows a Feedback tab', js(sid, '(function(){var b=document.querySelector(\'#hqNav button[data-pane="feedback"]\'); return !!b && b.offsetParent!==null && b.innerText.trim()==="Feedback";})()') is True)
    js(sid, '(function(){var b=document.querySelector(\'#hqNav button[data-pane="feedback"]\'); if(b) b.click(); return !!b;})()')
    S.until(sid, 'document.querySelectorAll("#fbList [data-fbnote]").length > 0', 25)
    time.sleep(0.4)
    ok('opening it shows the Feedback pane and hides Venues', js(sid, '!document.getElementById("paneFeedback").classList.contains("hidden") && document.getElementById("paneVenues").classList.contains("hidden")') is True)
    cs = cards(sid)
    ok('three notes this month, newest first (bingo, musical bingo, trivia)', len(cs) == 3 and 'bingo' in cs[0] and 'musical bingo' in cs[1] and 'trivia' in cs[2], cs)
    ok('a note shows its venue, game, rating, night and tags', 'Tugun Bowls Club (QLD)' in cs[1] and 'Not for me' in cs[1] and 'Too slow, Screen problems' in cs[1]
       and ('12 %s ' % BRIS.strftime('%b')) in cs[1], cs[1:2])
    ok('the totals: Loved it 2, Good 1, Not for me 1, 4 ratings (the rating with no words is counted, not listed)',
       'Loved it 2 · Good 1 · Not for me 1 · 4 ratings' in js(sid, 'document.getElementById("fbTotals").innerText'), js(sid, 'document.getElementById("fbTotals").innerText'))
    ok('the note that is an <img> tag shows as its letters, and nothing ran', js(sid, '(function(){var n=document.querySelectorAll("#fbList [data-fbnote]")[1].querySelector(".fbnote"); return n.textContent===%r && !document.querySelector("#fbList img") && !window.__xss;})()' % XSS) is True)
    ok('"wants a reply" links to ticket #1042 in the help desk', js(sid, '(function(){var a=document.querySelector("#fbList a.fbreply"); return !!a && a.getAttribute("href")==="#help-1042" && /ticket #1042/.test(a.innerText);})()') is True)
    ok('no email or contact name anywhere on the pane', js(sid, '!/@|Sam Kowalski/.test(document.getElementById("paneFeedback").innerText)') is True)

    print('\nIt fits a phone')
    ok('no sideways scroll at 390', js(sid, 'document.documentElement.scrollWidth <= window.innerWidth + 1') is True, js(sid, '[document.documentElement.scrollWidth, window.innerWidth]'))
    ok('every card, and the 300-letter note inside it, sits inside the screen (it wraps)', js(sid, '[].every.call(document.querySelectorAll("#fbList [data-fbnote], #fbList .fbnote"), function(c){var b=c.getBoundingClientRect(); return b.left>=0 && b.right<=window.innerWidth+0.5;})') is True)
    ok('the long note wraps onto several lines', js(sid, '(function(){var n=document.querySelectorAll("#fbList [data-fbnote]")[0].querySelector(".fbnote"); return n.getBoundingClientRect().height > 3*parseFloat(getComputedStyle(n).lineHeight);})()') is True)
    ok('month, venue, game, Refresh and the reply link are 44 px taps and on the screen', js(sid, '[].every.call(document.querySelectorAll("#fbMonth,#fbVenue,#fbGame,#fbRefresh,#fbList a.fbreply"), function(e){var b=e.getBoundingClientRect(); return b.height>=44 && b.right<=window.innerWidth+0.5 && b.left>=0;})') is True,
       js(sid, '[].map.call(document.querySelectorAll("#fbMonth,#fbVenue,#fbGame,#fbRefresh,#fbList a.fbreply"), function(e){var b=e.getBoundingClientRect(); return [e.id||e.className, Math.round(b.height), Math.round(b.right)];})'))
    shot(sid, 'feedback-390')

    print('\nThe filters')
    js(sid, '(function(){var s=document.getElementById("fbVenue"); s.value=%r; s.dispatchEvent(new Event("change")); return true;})()' % TUGUN)
    S.until(sid, 'document.querySelectorAll("#fbList [data-fbnote]").length === 1', 20)
    cs = cards(sid)
    ok('picking Tugun Bowls Club shows only its note', len(cs) == 1 and 'Tugun Bowls Club' in cs[0], cs)
    js(sid, '(function(){var s=document.getElementById("fbGame"); s.value="trivia"; s.dispatchEvent(new Event("change")); return true;})()')
    S.until(sid, '!!document.getElementById("fbEmpty")', 20)
    et = js(sid, 'document.getElementById("fbEmpty").innerText')
    ok('nothing to show: one plain line, inside the screen', et.startswith('No player trivia feedback for ') and et.endswith(' at Tugun Bowls Club.') and
       js(sid, 'document.getElementById("fbEmpty").getBoundingClientRect().right <= window.innerWidth + 0.5') is True, et)
    shot(sid, 'feedback-empty-390')
    ok('no script error', js(sid, 'JSON.stringify(window.__errs||[])') == '[]', js(sid, 'JSON.stringify(window.__errs||[])'))
    S.close_tab(tid)
finally:
    S.close()

total = PASS[0] + FAIL[0]
print('')
print('%d of %d checks passed' % (PASS[0], total))
EXPECTED = 16
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
print('ALL %d CHECKS PASSED' % total) if not FAIL[0] else None
sys.exit(1 if FAIL[0] else 0)
