#!/usr/bin/env python3
"""HQ > REPORTING > INSIGHTS, IN THE REAL PAGE, AT PHONE WIDTH, AGAINST THE REAL BILLING WORKER (Jobs row 457, 28 Nov 2026).

Opens the REAL hq.html in headless Chrome at 390 px (tools/browser-rig/admin_site.py, signed in as an HQ admin) with the REAL
Worker behind it: its POST /admin/insights runs on a fake database seeded with this week's nights (Deepwater Hotel: trivia and
musical bingo, 3 players; Tugun Bowls Club: bingo, 2 players; a night at the test venue, left out) and a night at Deepwater
last week (6 players). Every player row carries a name, an email and a mobile, so the page can be checked for none of them.
Checks the Insights tab is in Reporting, the 8 country tiles and their numbers, the page fits 390 px with no sideways scroll and
44 px taps, picking a venue shows its 5 tiles, 8 week lines and the trend line, an empty week is all zeros, there is no script
error and no player detail on the page, and the route refuses a request with no login.
Row 949c (28 Nov 2026): also opens Reporting > Monthly reports for the month two back and presses Refresh this month (the real
vprHqReport on the same fake database): The Royal Arms 3 players (a real night), Connies Country Club a game with nobody
(an empty night), Mini Bar Demo marked a house venue in HQ (5 players, out of the totals), Test Alpha (test, out). Checks
the tiles (1 venue with players, 1 night with players, 1 empty night, 3 players), the Not counted line, the house tag in
the table, 390 px with no sideways scroll, no script error and no player detail.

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
QUIET = vid(9)
ROYAL_ARMS, CONNIES, MINIBAR = vid(2), vid(4), vid(16)
# Row 949c: the month TWO back on the same 2am Brisbane clock as vp-reports-hq.js's month list (now + 8 h), on its 24th
# and 26th, picked in Monthly reports before Refresh this month. Not last month: in the first 8 to 14 days of a month this
# week's and last week's Mondays (in-s1..in-s5) fall in last month and its report counted them too (1 Dec 2026). Last
# week's Monday is at most 13 days back, so it never reaches the month two back; and the 24th or later is past the end of
# the oldest Insights week (12 weeks: this Monday minus 77 days, 7 days long) on every date, so the empty-week check
# below never sees them either (the 10th and 12th did, e.g. on Wed 23 Dec 2026).
_m2 = (NIGHT.replace(day=1) - datetime.timedelta(days=1)).replace(day=1) - datetime.timedelta(days=1)
LM10, LM12 = _m2.replace(day=24), _m2.replace(day=26)
REPORT_MONTH = '%04d-%02d' % (_m2.year, _m2.month)
LAST_MONTH_WORDS = _m2.strftime('%B %Y')   # row 949: a solo session (a game, nobody joined) is an empty night, never a night or a venue that ran a game
S = admin_site.Site(fonts=bool(A.shots), extra_db=hq_scenario.extra_db(), live_tables=['vp_admin_audit'])
hq_scenario.seed(S)
S.W.seed('vp_sessions', [
    {'id': 'in-s1', 'venue_id': DEEP, 'status': 'ended', 'opened_at': at(MON, 9), 'created_at': at(MON, 9), 'is_demo': False},
    {'id': 'in-s2', 'venue_id': TUGUN, 'status': 'ended', 'opened_at': at(MON, 10), 'created_at': at(MON, 10), 'is_demo': False},
    {'id': 'in-s3', 'venue_id': TEST_ALPHA, 'status': 'ended', 'opened_at': at(MON, 9), 'created_at': at(MON, 9), 'is_demo': False},
    {'id': 'in-s4', 'venue_id': DEEP, 'status': 'ended', 'opened_at': at(LAST_MON, 9), 'created_at': at(LAST_MON, 9), 'is_demo': False},
    {'id': 'in-s5', 'venue_id': QUIET, 'status': 'ended', 'opened_at': at(MON, 9), 'created_at': at(MON, 9), 'is_demo': False},
    {'id': 'mr-s1', 'venue_id': ROYAL_ARMS, 'status': 'ended', 'opened_at': at(LM10, 9), 'created_at': at(LM10, 9), 'started_at': at(LM10, 9), 'is_demo': False},
    {'id': 'mr-s2', 'venue_id': CONNIES, 'status': 'ended', 'opened_at': at(LM10, 9), 'created_at': at(LM10, 9), 'started_at': at(LM10, 9), 'is_demo': False},
    {'id': 'mr-s3', 'venue_id': MINIBAR, 'status': 'ended', 'opened_at': at(LM12, 9), 'created_at': at(LM12, 9), 'started_at': at(LM12, 9), 'is_demo': False},
    {'id': 'mr-s4', 'venue_id': TEST_ALPHA, 'status': 'ended', 'opened_at': at(LM12, 9), 'created_at': at(LM12, 9), 'started_at': at(LM12, 9), 'is_demo': False},
])
S.W.seed('vp_games', [
    {'id': 'in-g1', 'session_id': 'in-s1', 'seq': 1, 'format': 'trivia'}, {'id': 'in-g2', 'session_id': 'in-s1', 'seq': 2, 'format': 'musical_bingo'},
    {'id': 'in-g3', 'session_id': 'in-s2', 'seq': 1, 'format': 'bingo90'}, {'id': 'in-g4', 'session_id': 'in-s3', 'seq': 1, 'format': 'trivia'},
    {'id': 'in-g5', 'session_id': 'in-s4', 'seq': 1, 'format': 'trivia'}, {'id': 'in-g6', 'session_id': 'in-s5', 'seq': 1, 'format': 'musical_bingo'},
    {'id': 'mr-g1', 'session_id': 'mr-s1', 'seq': 1, 'format': 'bingo90', 'started_at': at(LM10, 9, 30)},
    {'id': 'mr-g2', 'session_id': 'mr-s2', 'seq': 1, 'format': 'bingo90', 'started_at': at(LM10, 9, 30)},
    {'id': 'mr-g3', 'session_id': 'mr-s3', 'seq': 1, 'format': 'bingo90', 'started_at': at(LM12, 9, 30)},
    {'id': 'mr-g4', 'session_id': 'mr-s4', 'seq': 1, 'format': 'bingo90', 'started_at': at(LM12, 9, 30)},
])
PL = []
for s, n in (('in-s1', 3), ('in-s2', 2), ('in-s3', 4), ('in-s4', 6), ('mr-s1', 3), ('mr-s3', 5), ('mr-s4', 2)):
    for i in range(n):
        k = len(PL) + 1
        PL.append({'id': 'in-p%d' % k, 'session_id': s, 'is_test': False, 'display_name': 'Zelda%d' % k, 'first_name': 'Zelda', 'last_name': 'Quokka',
                   'email': 'zelda%d@example.com' % k, 'mobile': '0412345%03d' % k, 'postcode': '4221', 'device_id': 'dev-%d' % k, 'kicked': False,
                   'joined_at': at(LM10 if s == 'mr-s1' else LM12, 9, 10) if s.startswith('mr-') else None})
S.W.seed('vp_players', PL)
# Row 949c: Mini Bar Demo marked a house venue in HQ (ours), added to the audit rows hq_scenario already seeded.
S.W.seed('vp_admin_audit', hq_scenario.audit_rows(S.W.info['uid']) + [
    {'id': 'mr-a1', 'actor_admin': S.W.info['uid'], 'actor_label': 'Dean', 'action': 'venue_marked_house', 'target': 'venue:' + MINIBAR,
     'detail': {}, 'created_at': at(LM10, 1)}])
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

    print('\nMonthly reports, the month two back, after Refresh this month (row 949c)')
    js(sid, '(function(){var b=document.querySelector(\'#hqNav button[data-pane="reports"]\'); if(b) b.click(); return !!b;})()')
    S.until(sid, '!!document.getElementById("rpRemake")', 25)
    pick(sid, 'rpMonth', REPORT_MONTH)
    S.until(sid, '!!document.getElementById("rpRemake") && document.getElementById("rpMonth").value === %r && document.getElementById("rpBody").innerText.indexOf(%r) >= 0' % (REPORT_MONTH, 'Nothing stored for ' + LAST_MONTH_WORDS), 25)
    js(sid, 'document.getElementById("rpRemake").click()')
    S.until(sid, '!!document.getElementById("rpNotCounted")', 30)
    time.sleep(0.4)
    rtiles = js(sid, 'JSON.stringify([].map.call(document.querySelectorAll("#rpBody .scard"), function(c){return [c.querySelector(".k").innerText, c.querySelector(".v").innerText];}))') or '[]'
    rt = dict(_j.loads(rtiles))
    ok('tiles: 1 venue with players (The Royal Arms), 1 night with players, 1 empty or test-only night (Connies), 3 players',
       (rt.get('Venues with players'), rt.get('Nights with players'), rt.get('Empty or test-only nights'), rt.get('Players')) == ('1', '1', '1', '3'), rt)
    nc = js(sid, 'document.getElementById("rpNotCounted").innerText')
    ok('the Not counted line: Test Alpha as a test venue and Mini Bar Demo as a house venue, with their numbers, and the empty night',
       nc == 'Not counted: 1 test venue (1 night with players, 0 empty, 2 players) · 1 house venue (1 night with players, 0 empty, 5 players). 1 empty or test-only night at customer venues (1 game) left out of Nights and the average.', nc)
    body = js(sid, 'document.getElementById("rpBody").innerText') or ''
    ok('the table tags Mini Bar Demo "(house, not in totals)", says Connies\' "+1 empty", and has no test venue (Show test venues off)',
       'Mini Bar Demo (house, not in totals)' in body and '+1 empty' in body and 'Test Alpha' not in body and ('3 players across 1 venues in ' + LAST_MONTH_WORDS) in body, body[:600])
    ok('Monthly reports fits 390: no sideways scroll, every tile inside the screen', js(sid, 'document.documentElement.scrollWidth <= window.innerWidth + 1 && [].every.call(document.querySelectorAll("#rpBody .scard"), function(c){var b=c.getBoundingClientRect(); return b.left>=0 && b.right<=window.innerWidth+0.5;})') is True,
       js(sid, '[document.documentElement.scrollWidth, window.innerWidth]'))
    ok('no player detail and no script error on Monthly reports', js(sid, '!/@|Zelda|Quokka|0412345/.test(document.getElementById("paneReports").innerText)') is True and js(sid, 'JSON.stringify(window.__errs||[])') == '[]',
       js(sid, 'JSON.stringify(window.__errs||[])'))
    shot(sid, 'monthly-report-390')

    print('\nMonthly reports, an OLD stored copy (made before row 949c) for the month before that (review 949c SHOULD 1 + NIT 1)')
    stored = list(S.W.table('vp_month_reports') or [])
    old_month = js(sid, 'document.getElementById("rpMonth").options[3].value')
    if stored and old_month:
        o = _j.loads(_j.dumps(stored[0]))
        od = o.get('data') or {}
        od.pop('nights_rule', None)
        od.pop('not_counted', None)
        (od.get('totals') or {}).pop('empty_nights', None)
        od['month'] = old_month
        o['month'] = old_month
        S.W.seed('vp_month_reports', stored + [o])
    pick(sid, 'rpMonth', old_month)
    S.until(sid, '!!document.getElementById("rpOldRule")', 25)
    time.sleep(0.4)
    ot = dict(_j.loads(js(sid, 'JSON.stringify([].map.call(document.querySelectorAll("#rpBody .scard"), function(c){return [c.querySelector(".k").innerText, c.querySelector(".v").innerText];}))') or '[]'))
    ok('an old stored copy titles its tiles the old way: "Venues with a night" and "Nights", never "... with players", and no empty-night number',
       'Venues with a night' in ot and 'Nights' in ot and 'Venues with players' not in ot and 'Nights with players' not in ot and ot.get('Empty or test-only nights') == '-', ot)
    ol = js(sid, '(document.getElementById("rpOldRule")||{}).innerText') or ''
    ok('to the owner login the old-copy line says "Refresh this month to count it the new way." and the Refresh this month button is there',
       ol.startswith('This stored copy was made under the old rule:') and ol.endswith('Refresh this month to count it the new way.') and js(sid, '!!document.getElementById("rpRemake")') is True, ol)
    ok('the old copy fits 390: no sideways scroll, the gold line and every tile inside the screen, no script error',
       js(sid, 'document.documentElement.scrollWidth <= window.innerWidth + 1 && [].every.call(document.querySelectorAll("#rpBody .scard, #rpOldRule"), function(c){var b=c.getBoundingClientRect(); return b.left>=0 && b.right<=window.innerWidth+0.5;})') is True
       and js(sid, 'JSON.stringify(window.__errs||[])') == '[]', js(sid, '[document.documentElement.scrollWidth, window.innerWidth, JSON.stringify(window.__errs||[])]'))
    S.close_tab(tid)
finally:
    S.close()

total = PASS[0] + FAIL[0]
print('')
print('%d of %d checks passed' % (PASS[0], total))
EXPECTED = 24
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
print('ALL %d CHECKS PASSED' % total) if not FAIL[0] else None
sys.exit(1 if FAIL[0] else 0)
