#!/usr/bin/env python3
"""HQ > REPORTING > INSIGHTS, IN THE REAL PAGE, AT PHONE WIDTH, AGAINST THE REAL BILLING WORKER (Jobs row 457, 28 Nov 2026).

Opens the REAL hq.html in headless Chrome at 390 px (tools/browser-rig/admin_site.py, signed in as an HQ admin) with the REAL
Worker behind it: its POST /admin/insights runs on a fake database seeded with this week's nights (Deepwater Hotel: trivia and
musical bingo, 3 players; Tugun Bowls Club: bingo, 2 players; a night at the test venue, left out) and a night at Deepwater
last week (6 players). Every player row carries a name, an email and a mobile, so the page can be checked for none of them.
Checks the Insights tab is in Reporting, the 8 country tiles and their numbers, the page fits 390 px with no sideways scroll and
44 px taps, picking a venue shows its 5 tiles, 8 week lines and the trend line, an empty week is all zeros, there is no script
error and no player detail on the page, and the route refuses a request with no login.

Takes the heavy lock first (VP_WAIT_LOCK seconds to wait). Shots: --shots DIR.     python3 tools/hq-insights-in-chrome.test.py [--shots DIR]
"""
import argparse, os, sys, time, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import gatelib  # noqa: E402
import admin_site, hq_scenario  # noqa: E402
from hq_scenario import TUGUN, DEEP, vid  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--shots')
A = ap.parse_args()
PASS, FAIL = [0], [0]
if not gatelib.hold_lock_or_refuse('hq-insights-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
    print('REFUSED: another live Chrome run holds /tmp/vp-heavy.lock')
    sys.exit(3)


def ok(label, good, detail=''):
    if good:
        PASS[0] += 1
        print('  ok   %s' % label)
    else:
        FAIL[0] += 1
        print('  FAIL %s%s' % (label, ('  (%s)' % (str(detail)[:400],)) if detail != '' else ''))


# THIS week in Brisbane (UTC+10, no daylight saving; a night ends at 2 am, as the Worker's vpfNight), because the page opens
# on it. Every row sits on its Monday at a fixed hour (09:00 UTC is 7 pm there), never "minutes ago".
NIGHT = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=8)).date()
MON = NIGHT - datetime.timedelta(days=NIGHT.weekday())
LAST_MON = MON - datetime.timedelta(days=7)
def at(day, hh, mm=0):
    return '%sT%02d:%02d:00.000Z' % (day.isoformat(), hh, mm)

TEST_ALPHA = vid(15)
QUIET = vid(9)   # row 949: a solo session (a game, nobody joined) is an empty night, never a night or a venue that ran a game
S = admin_site.Site(fonts=bool(A.shots), extra_db=hq_scenario.extra_db(), live_tables=['vp_admin_audit'])
hq_scenario.seed(S)
S.W.seed('vp_sessions', [
    {'id': 'in-s1', 'venue_id': DEEP, 'status': 'ended', 'opened_at': at(MON, 9), 'created_at': at(MON, 9), 'is_demo': False},
    {'id': 'in-s2', 'venue_id': TUGUN, 'status': 'ended', 'opened_at': at(MON, 10), 'created_at': at(MON, 10), 'is_demo': False},
    {'id': 'in-s3', 'venue_id': TEST_ALPHA, 'status': 'ended', 'opened_at': at(MON, 9), 'created_at': at(MON, 9), 'is_demo': False},
    {'id': 'in-s4', 'venue_id': DEEP, 'status': 'ended', 'opened_at': at(LAST_MON, 9), 'created_at': at(LAST_MON, 9), 'is_demo': False},
    {'id': 'in-s5', 'venue_id': QUIET, 'status': 'ended', 'opened_at': at(MON, 9), 'created_at': at(MON, 9), 'is_demo': False},
])
S.W.seed('vp_games', [
    {'id': 'in-g1', 'session_id': 'in-s1', 'seq': 1, 'format': 'trivia'}, {'id': 'in-g2', 'session_id': 'in-s1', 'seq': 2, 'format': 'musical_bingo'},
    {'id': 'in-g3', 'session_id': 'in-s2', 'seq': 1, 'format': 'bingo90'}, {'id': 'in-g4', 'session_id': 'in-s3', 'seq': 1, 'format': 'trivia'},
    {'id': 'in-g5', 'session_id': 'in-s4', 'seq': 1, 'format': 'trivia'}, {'id': 'in-g6', 'session_id': 'in-s5', 'seq': 1, 'format': 'musical_bingo'},
])
PL = []
for s, n in (('in-s1', 3), ('in-s2', 2), ('in-s3', 4), ('in-s4', 6)):
    for i in range(n):
        k = len(PL) + 1
        PL.append({'id': 'in-p%d' % k, 'session_id': s, 'is_test': False, 'display_name': 'Zelda%d' % k, 'first_name': 'Zelda', 'last_name': 'Quokka',
                   'email': 'zelda%d@example.com' % k, 'mobile': '0412345%03d' % k, 'postcode': '4221'})
S.W.seed('vp_players', PL)
S.W.seed('vp_game_feedback', [
    {'id': 'in-f1', 'venue_id': DEEP, 'session_id': None, 'game_id': None, 'format': 'trivia', 'source': 'player', 'rating': 3, 'created_at': at(MON, 9, 30)},
    {'id': 'in-f2', 'venue_id': TUGUN, 'session_id': None, 'game_id': None, 'format': 'bingo', 'source': 'player', 'rating': 1, 'created_at': at(MON, 10, 30)},
])
PRE = 'window.__errs=[];window.addEventListener("error",function(e){window.__errs.push(String(e.message))});'


def js(sid, e):
    return S.js(sid, e)


def shot(sid, name):
    if A.shots:
        os.makedirs(A.shots, exist_ok=True)
        S.shot(sid, os.path.join(A.shots, name + '.png'), full=True)


def tiles(sid):
    return js(sid, 'JSON.stringify([].map.call(document.querySelectorAll("#inTiles [data-intile]"), function(c){return [c.getAttribute("data-intile"), c.querySelector(".invalue").innerText];}))') or '[]'


def pick(sid, sel, value):
    js(sid, '(function(){var s=document.getElementById(%r); s.value=%r; s.dispatchEvent(new Event("change")); return true;})()' % (sel, value))


try:
    print('\nThe route, with no login')
    r = S.W.ask('POST', '/admin/insights', {}, {})
    ok('POST /admin/insights with no login is refused (401) and returns no numbers', r.get('status') == 401 and 'total' not in (r.get('body') or {}), r)

    print('\nThe tab, on a phone (390)')
    tid, sid = S.open('/app/hq.html?as=admin', 390, 844, True, PRE)
    S.until(sid, 'document.querySelectorAll("#venueRows tr").length > 0', 25)
    js(sid, '(function(){var g=document.querySelector(\'#hqGroups button[data-group="reporting"]\'); if(g) g.click(); return !!g;})()')
    time.sleep(0.4)
    ok('Reporting shows an Insights tab', js(sid, '(function(){var b=document.querySelector(\'#hqNav button[data-pane="insights"]\'); return !!b && b.offsetParent!==null && b.innerText.trim()==="Insights";})()') is True)
    js(sid, '(function(){var b=document.querySelector(\'#hqNav button[data-pane="insights"]\'); if(b) b.click(); return !!b;})()')
    S.until(sid, 'document.querySelectorAll("#inTiles [data-intile]").length > 0', 25)
    time.sleep(0.4)
    ok('opening it shows the Insights pane and hides Venues', js(sid, '!document.getElementById("paneInsights").classList.contains("hidden") && document.getElementById("paneVenues").classList.contains("hidden")') is True)
    import json as _j
    t = dict(_j.loads(tiles(sid)))
    ok('9 tiles for the country, in order (row 949: Empty or test-only nights after Nights with players)', [k for k, _ in _j.loads(tiles(sid))] == ['venues', 'nights', 'empty', 'games', 'players', 'bygame', 'signups', 'cancelled', 'feedback'], tiles(sid))
    ok('2 venues with players, 2 nights with players, 1 empty night (Quiet Inn\'s solo musical bingo), 3 games, 5 players (the test venue and last week left out)', (t.get('venues'), t.get('nights'), t.get('empty'), t.get('games'), t.get('players')) == ('2', '2', '1', '3', '5'), t)
    ok('games by type and the ratings in words', t.get('bygame') == 'trivia 1 · musical bingo 1 · bingo 1' and t.get('feedback') == 'Loved it 1 · Good 0 · Not for me 1', t)

    print('\nIt fits a phone')
    ok('no sideways scroll at 390', js(sid, 'document.documentElement.scrollWidth <= window.innerWidth + 1') is True, js(sid, '[document.documentElement.scrollWidth, window.innerWidth]'))
    ok('every tile sits inside the screen', js(sid, '[].every.call(document.querySelectorAll("#inTiles [data-intile]"), function(c){var b=c.getBoundingClientRect(); return b.left>=0 && b.right<=window.innerWidth+0.5;})') is True)
    ok('week, venue and Refresh are 44 px taps and on the screen', js(sid, '[].every.call(document.querySelectorAll("#inWeek,#inVenuePick,#inRefresh"), function(e){var b=e.getBoundingClientRect(); return b.height>=44 && b.right<=window.innerWidth+0.5 && b.left>=0;})') is True,
       js(sid, '[].map.call(document.querySelectorAll("#inWeek,#inVenuePick,#inRefresh"), function(e){var b=e.getBoundingClientRect(); return [e.id, Math.round(b.height), Math.round(b.right)];})'))
    shot(sid, 'insights-390')

    print('\nOne venue')
    pick(sid, 'inVenuePick', DEEP)
    S.until(sid, 'document.querySelectorAll("#inVenue [data-inweek]").length === 8', 20)
    t = _j.loads(tiles(sid))
    ok('Deepwater Hotel: 6 tiles, 1 night, 2 games, 3 players', [k for k, _ in t] == ['nights', 'empty', 'games', 'players', 'bygame', 'feedback'] and dict(t).get('nights') == '1' and dict(t).get('games') == '2' and dict(t).get('players') == '3', t)
    rows = js(sid, 'JSON.stringify([].map.call(document.querySelectorAll("#inVenue [data-inweek]"), function(r){return r.querySelector(".inwords").innerText;}))')
    rows = _j.loads(rows or '[]')
    ok('8 week lines, newest first: this week, then last week\'s 6 players', len(rows) == 8 and rows[0] == '1 night · 2 games · 3 players' and rows[1] == '1 night · 1 game · 6 players', rows)
    tr = js(sid, 'document.querySelector("#inVenue .intrend").innerText')
    ok('the trend line says it is down, with the numbers', tr == 'Down: 3 players this week, 6 a week on average over the one earlier week with a night.', tr)
    ok('the week lines fit the screen and no sideways scroll', js(sid, 'document.documentElement.scrollWidth <= window.innerWidth + 1 && [].every.call(document.querySelectorAll("#inVenue [data-inweek]"), function(c){var b=c.getBoundingClientRect(); return b.right<=window.innerWidth+0.5;})') is True)
    shot(sid, 'insights-venue-390')

    print('\nAn empty week, and what is never on the page')
    pick(sid, 'inVenuePick', '')
    time.sleep(0.6)
    oldest = js(sid, '(function(){var o=document.getElementById("inWeek").options; return o[o.length-1].value;})()')
    pick(sid, 'inWeek', oldest)
    S.until(sid, '/^The whole country, /.test(document.getElementById("inStatus").innerText) && document.querySelector(\'#inTiles [data-intile="players"] .invalue\') && document.querySelector(\'#inTiles [data-intile="players"] .invalue\').innerText === "0"', 20)
    t = dict(_j.loads(tiles(sid)))
    ok('a week with nothing in it: 0 venues, 0 players, games by type says None', t.get('venues') == '0' and t.get('players') == '0' and t.get('bygame') == 'None', t)
    ok('no player name, email or mobile anywhere on the pane', js(sid, '!/@|Zelda|Quokka|0412345/.test(document.getElementById("paneInsights").innerText)') is True)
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
