#!/usr/bin/env python3
"""HQ'S VENUE LIST AND ITS TWO CHASE LISTS, IN THE REAL PAGE, AGAINST THE REAL BILLING WORKER.

Dean, 19 Oct 2026:
  1. Count badges on the Quiet and Cancelled tabs, like the Help desk tab: the venues that newly
     appeared on that list and nobody has contacted yet. "Mark contacted" on each row records who
     and when (shown on the row, and in the audit log), and the badge counts the ones not marked.
     The marks are vp_admin_audit rows written by the Worker's /admin/audit, so every HQ admin sees
     the same count. A mark from an EARLIER spell (rung in September, played again, quiet again; or
     an earlier cancellation) does not count for the new one.
  2. The Venues list hides venues that have LEFT (ended, cancelled, archived) unless "Show
     cancelled" is ticked, but the search box still finds them. Unpaid venues stay: they need chasing.

This opens the REAL hq.html in headless Chrome (tools/browser-rig/admin_site.py). The real billing
Worker answers /admin/quiet-venues from its sessions and /admin/audit writes the contact rows, and
the page reads vp_admin_audit back from that same database, so a click is seen the way it is live.

    python3 tools/hq-lists-in-chrome.test.py [--shots DIR]
"""
import argparse, datetime, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import gatelib  # noqa: E402
import admin_site  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--shots')
A = ap.parse_args()

# One Chrome suite at a time on this Mac (VP_WAIT_LOCK seconds to wait for the heavy lock).
if not gatelib.hold_lock_or_refuse('hq-lists-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
    print('REFUSED: another live Chrome run holds /tmp/vp-heavy.lock')
    sys.exit(3)

PASS, FAIL = [0], [0]


def ok(label, good, detail=''):
    if good:
        PASS[0] += 1
        print('  ok   %s%s' % (label, ('  (%s)' % (detail,)) if detail != '' else ''))
    else:
        FAIL[0] += 1
        print('  FAIL %s%s' % (label, ('  (%s)' % (detail,)) if detail != '' else ''))


NOW = datetime.datetime.now(datetime.timezone.utc)
def ago(days):
    return (NOW - datetime.timedelta(days=days)).strftime('%Y-%m-%dT%H:%M:%S.000Z')


def vid(n):
    return '30000000-0000-4000-8000-%012d' % n


V = {   # name: (n, status, suspended_reason, last night (days ago) or None, cancelling)
    'Active Arms':        (1, 'active', None, 1, False),
    'Quiet Rung Hotel':   (2, 'active', None, 20, False),
    'Quiet Again Tavern': (3, 'active', None, 12, False),
    'Quiet New Inn':      (4, 'active', None, 9, False),
    'Unpaid Club':        (5, 'suspended', 'nonpayment', 3, False),
    'Ended Bowls':        (6, 'suspended', 'ended', 100, False),
    'Archived Hotel':     (7, 'suspended', 'archived', 200, False),
    'Leaving Lounge':     (8, 'active', None, 1, True),
    'Twice Gone Pub':     (9, 'active', None, 1, True),
    # Row 949b (finding 6): a host alone in a lobby 2 days ago (0 players) is NOT a night; a test venue by name and a
    # house venue are never on the quiet list. Solo Lobby Inn is rung this spell (audit below) so the badges keep their counts.
    'Solo Lobby Inn':     (10, 'active', None, 2, False),
    'Test Bravo Bar':     (11, 'active', None, None, False),
    'House Bar':          (12, 'active', None, None, False),
}
SOLO = {10}   # sessions with nobody in them
venues, sessions, flags, players = [], [], [], []
for name, (n, st, why, last, canc) in V.items():
    venues.append({'id': vid(n), 'name': name, 'slug': name.lower().replace(' ', '-'), 'status': st,
                   'suspended_reason': why, 'created_at': ago(400), 'timezone': 'Australia/Sydney',
                   'founding_id': None, 'group_id': None, 'max_players': 60, 'au_state': 'NSW', 'postcode': '2000'})
    flags.append({'id': vid(n), 'cancel_at_period_end': canc})
    if last is not None:
        sid_ = '31000000-0000-4000-8000-%012d' % n
        sessions.append({'id': sid_, 'venue_id': vid(n), 'opened_at': ago(last), 'started_at': ago(last), 'ended_at': ago(last)})
        if n not in SOLO:   # row 949b: a night is a night only with a real player in it
            players.append({'id': 'p-%d' % n, 'session_id': sid_, 'device_id': 'd-%d' % n, 'is_test': False, 'kicked': False})


def audit(action, n, days, who='Sam'):
    return {'id': 'a-%s-%d-%d' % (action, n, days), 'action': action, 'target': 'venue:' + vid(n), 'created_at': ago(days),
            'actor_label': who, 'detail': {}}


AUDIT = [
    audit('venue_quiet_contacted', 2, 10),          # rung during this quiet spell: done
    audit('venue_quiet_contacted', 3, 30),          # rung BEFORE they played again: this spell is new
    audit('venue_archived', 7, 150),
    audit('venue_cancel_scheduled', 8, 5),
    audit('venue_cancel_contacted', 8, 2),          # rung about this cancellation: done
    audit('venue_cancel_scheduled', 9, 3),
    audit('venue_cancel_contacted', 9, 40),         # rung about an EARLIER cancellation: not this one
    audit('venue_cancel_undone', 9, 35),
    audit('venue_cancel_scheduled', 9, 45),
    audit('venue_quiet_contacted', 10, 1),          # row 949b: Solo Lobby Inn rung this spell (its spell began at set-up)
    audit('venue_marked_house', 12, 50),            # row 949b: a house venue (ours)
]
# venues the stand-in supabase-js answers; the cancelling flags ride in on the same table, as live
fake_venues = [dict(v, **{'cancel_at_period_end': f['cancel_at_period_end']}) for v, f in zip(venues, flags)]

S = admin_site.Site(fonts=bool(A.shots), extra_db={'vp_venues': fake_venues}, live_tables=['vp_admin_audit'])
UID = S.W.info['uid']
S.W.seed('vp_platform_admins', [{'auth_user_id': UID, 'role': 'owner', 'label': 'Dean'}])
S.W.seed('vp_venues', venues)
S.W.seed('vp_sessions', sessions)
S.W.seed('vp_players', players)
S.W.seed('vp_game_reports', [])
S.W.seed('vp_admin_audit', AUDIT)


def names(sid):
    return S.js(sid, '[].map.call(document.querySelectorAll("#venueRows .vn"), function(e){return e.textContent;})') or []


BADGE_JS = ('(function(){var s=document.querySelector(\'#hqNav button[data-pane="%s"] .tabcount\');'
            'return s ? (s.hidden ? "hidden" : s.textContent) : "none";})()')
def badge(sid, pane):
    return S.js(sid, BADGE_JS % pane)


def shot(sid, name):
    if A.shots:
        os.makedirs(A.shots, exist_ok=True)
        S.shot(sid, os.path.join(A.shots, name + '.png'))


try:
    tid, sid = S.open('/app/hq.html?as=admin', 1280, 1000)
    S.until(sid, 'document.querySelectorAll("#venueRows .vn").length > 0', 20)
    time.sleep(1.5)

    print('\nthe Venues list: venues that have left are hidden, unpaid ones are not, search finds anyone')
    shown = names(sid)
    ok('active, quiet, cancelling-but-still-playing and UNPAID venues are listed',
       all(n in shown for n in ['Active Arms', 'Quiet Rung Hotel', 'Unpaid Club', 'Leaving Lounge']), shown)
    ok('ended and archived venues are not', 'Ended Bowls' not in shown and 'Archived Hotel' not in shown, shown)
    # Row 949-shoulds (HQ audit finding 4): one test rule for lists and numbers: a venue that is a test by its name is off
    # the list with no mark; Show test venues brings it back, saying why. A house venue stays on the list.
    ok('a test venue by name (Test Bravo Bar, not marked) is not on the Venues list; the house venue is', 'Test Bravo Bar' not in shown and 'House Bar' in shown, shown)
    # 3 Nov 2026: the "Show cancelled" tick became the Cancelled option in the drop-down, one place to find them.
    ok('the Cancelled option says how many have left', S.js(sid, 'document.querySelector(\'#venueFilter option[value="cancelled"]\').textContent') == 'Cancelled (2)',
       S.js(sid, '(document.querySelector(\'#venueFilter option[value="cancelled"]\')||{}).textContent'))
    shot(sid, 'hq-venues-default')
    S.js(sid, 'var i=document.getElementById("venueSearch"); i.value="ended"; i.dispatchEvent(new Event("input")); true')
    time.sleep(0.3)
    ok('searching "ended" finds Ended Bowls while it is hidden', names(sid) == ['Ended Bowls'], names(sid))
    S.js(sid, 'var i=document.getElementById("venueSearch"); i.value="archived hot"; i.dispatchEvent(new Event("input")); true')
    time.sleep(0.3)
    ok('and an archived venue too', names(sid) == ['Archived Hotel'], names(sid))
    shot(sid, 'hq-venues-search-finds-hidden')
    S.js(sid, 'var i=document.getElementById("venueSearch"); i.value=""; i.dispatchEvent(new Event("input")); true')
    S.js(sid, 'var s=document.getElementById("venueFilter"); s.value="cancelled"; s.dispatchEvent(new Event("change")); true')
    time.sleep(0.3)
    shown = names(sid)
    ok('choosing Cancelled lists exactly the two that have left, and nothing else', sorted(shown) == ['Archived Hotel', 'Ended Bowls'], shown)
    shot(sid, 'hq-venues-show-cancelled')
    S.js(sid, 'var s=document.getElementById("venueFilter"); s.value="all"; s.dispatchEvent(new Event("change")); true')

    print('\nthe tab badges, on page load, before either tab is opened')
    S.until(sid, '(function(){var a=document.querySelector(\'#hqNav button[data-pane="quiet"] .tabcount\'),'
                 'b=document.querySelector(\'#hqNav button[data-pane="cancelled"] .tabcount\'); return a && b;})()', 15)
    ok('Quiet: 2 (a new quiet venue, and one rung about an EARLIER spell); the one rung this spell and the ended one do not count',
       badge(sid, 'quiet') == '2', badge(sid, 'quiet'))
    # 21 Oct 2026: a venue whose subscription ENDED (Ended Bowls) has left too, and was missing from the
    # Cancelled screen for the 30 days before it is archived. It counts now: nobody has rung it.
    ok('Cancelled: 3 (the archived one and the ended one nobody rang, and one rung about an EARLIER cancellation)',
       badge(sid, 'cancelled') == '3', badge(sid, 'cancelled'))
    # HQ menu (18 Nov 2026): the Venues section adds up Quiet's count (Cancelled's counts on Sales, not twice).
    vsec = S.js(sid, '(function(){var b=document.querySelector("#hqGroups [data-group=venues] .hdbadge");return b ? (b.hidden ? "hidden" : b.textContent) : "none";})()')
    ok('the Venues section wears Quiet\'s 2, and nothing from Cancelled', vsec == '2', vsec)
    ok('in the help desk tab\'s red badge style', 'rgb(229, 72, 77)' in (S.js(sid, 'getComputedStyle(document.querySelector(\'#hqNav button[data-pane="quiet"] .tabcount\')).backgroundColor') or ''),
       S.js(sid, 'getComputedStyle(document.querySelector(\'#hqNav button[data-pane="quiet"] .tabcount\')).backgroundColor'))
    shot(sid, 'hq-tab-badges')

    print('\nMark contacted on the Quiet tab, through the real Worker')
    S.js(sid, 'document.querySelector(\'#hqNav button[data-pane="quiet"]\').click(); true')
    S.until(sid, '!!document.querySelector(\'#quietRows button[data-qcontact="%s"]\')' % vid(4), 15)
    rows = S.js(sid, '[].map.call(document.querySelectorAll("#quietRows tr b"), function(e){return e.textContent;})') or []
    ok('the quiet list holds the three quiet customers, and the one whose only session was a host alone, and not the ended venue',
       sorted(rows) == ['Quiet Again Tavern', 'Quiet New Inn', 'Quiet Rung Hotel', 'Solo Lobby Inn'], rows)
    # Row 949b (finding 6): the three new checks.
    solo_txt = S.js(sid, '(function(){var b=[].filter.call(document.querySelectorAll("#quietRows tr b"),function(e){return e.textContent==="Solo Lobby Inn";})[0];'
                         'return b ? b.closest("tr").innerText : "";})()') or ''
    ok('a host alone in a lobby 2 days ago did not reset Solo Lobby Inn\'s clock: over a year, with its empty session said',
       'over a year' in solo_txt and 'empty session' in solo_txt, solo_txt)
    ok('a test venue by name and a house venue are not on the quiet list', 'Test Bravo Bar' not in rows and 'House Bar' not in rows, rows)
    ok('the column says Last night with players', S.js(sid, '[].map.call(document.querySelectorAll("#paneQuiet th"),function(e){return e.textContent;}).join("|")') == 'Venue|Quiet for|Last night with players|',
       S.js(sid, '[].map.call(document.querySelectorAll("#paneQuiet th"),function(e){return e.textContent;}).join("|")'))
    # Row 949-shoulds (review 949-final2 S-A): the stacked layout is for phones only; a laptop keeps the table.
    dk = S.json(sid, 'JSON.stringify({td:getComputedStyle(document.querySelector("#quietRows tr td")).display,th:getComputedStyle(document.querySelector("#paneQuiet thead")).display})', {}) or {}
    ok('at 1280 px the Quiet list is still a table (cells side by side, heading row shown)', dk.get('td') == 'table-cell' and dk.get('th') == 'table-header-group', dk)
    ok('the one rung this spell shows who and when', 'by sam' in (S.js(sid, 'document.getElementById("quietRows").innerText') or '').lower())
    S.js(sid, 'document.querySelector(\'#quietRows button[data-qcontact="%s"]\').click(); true' % vid(4))
    S.until(sid, '!document.querySelector(\'#quietRows button[data-qcontact="%s"]\')' % vid(4), 15)
    # The button goes at once; the row and the badge are redrawn when the Worker has answered. Wait
    # for that, not half a second: on a busy machine (20 Oct 2026) half a second was not enough.
    S.until(sid, '/by dean/i.test(document.getElementById("quietRows").innerText) && ' + BADGE_JS % 'quiet' + '==="1"', 30)
    mark = [a for a in S.W.table('vp_admin_audit') if a.get('action') == 'venue_quiet_contacted' and a.get('target') == 'venue:' + vid(4)]
    ok('the mark is an audit row, by Dean, for that venue', len(mark) == 1 and mark[0].get('actor_label') == 'Dean', mark)
    ok('the row now says Contacted by Dean', 'by dean' in (S.js(sid, 'document.getElementById("quietRows").innerText') or '').lower())
    ok('and the Quiet badge drops to 1', badge(sid, 'quiet') == '1', badge(sid, 'quiet'))
    shot(sid, 'hq-quiet-after-mark')

    print('\nMark contacted on the Cancelled tab')
    """WHILE THE HISTORY IS STILL LOADING (20 Oct 2026). Marking a venue contacted on the Quiet tab throws
    the cancellation history away, so opening this tab reloads it. Changing the filter before the reload
    landed drew the list from NO history: every venue that had left showed "Mark contacted", the one
    already rung included, and the badge counted it. Found because this suite, under load, read the
    list in that gap. Tab, filter and read happen in ONE evaluation here, so the reload cannot land in
    between, whatever the machine is doing: the gap is reproduced every run, not by luck."""
    in_gap = S.js(sid, '(function(){document.querySelector(\'#hqNav button[data-pane="cancelled"]\').click();'
                       'var f=document.getElementById("cxFilter"); f.value="all"; f.dispatchEvent(new Event("change"));'
                       'return {offered:!!document.querySelector(\'button[data-cxcontact="%s"]\'), badge:%s};})()' % (vid(8), BADGE_JS % 'cancelled'))
    ok('while the history is still loading, a venue already rung is not offered Mark contacted and the badge does not count it',
       isinstance(in_gap, dict) and in_gap.get('offered') is False and in_gap.get('badge') == '3', in_gap)
    S.until(sid, '!!document.querySelector(\'button[data-cxcontact="%s"]\')' % vid(9), 15)
    ok('the venue rung about an earlier cancellation is offered Mark contacted again',
       S.js(sid, '!!document.querySelector(\'button[data-cxcontact="%s"]\')' % vid(9)) is True)
    ok('the one rung about this cancellation is not', S.js(sid, '!document.querySelector(\'button[data-cxcontact="%s"]\')' % vid(8)) is True)
    S.js(sid, 'document.querySelector(\'button[data-cxcontact="%s"]\').click(); true' % vid(9))
    S.until(sid, '!document.querySelector(\'button[data-cxcontact="%s"]\')' % vid(9), 15)
    S.until(sid, BADGE_JS % 'cancelled' + '==="2"', 30)
    mark = [a for a in S.W.table('vp_admin_audit') if a.get('action') == 'venue_cancel_contacted' and a.get('target') == 'venue:' + vid(9)]
    ok('written to the audit log by Dean', len(mark) == 2 and any(m.get('actor_label') == 'Dean' for m in mark), mark)
    ok('and the Cancelled badge drops to 2', badge(sid, 'cancelled') == '2', badge(sid, 'cancelled'))
    shot(sid, 'hq-cancelled-after-mark')
    # Row 949-shoulds (finding 4), at the end of this tab so the switch cannot race the badge checks above.
    S.js(sid, 'document.getElementById("showTest").click(); true')
    S.until(sid, '[].some.call(document.querySelectorAll("#venueRows .vn"), function(e){return e.textContent==="Test Bravo Bar";})', 10)
    tb = S.js(sid, '(function(){var e=[].filter.call(document.querySelectorAll("#venueRows .vn"),function(e){return e.textContent==="Test Bravo Bar";})[0];return e ? e.closest("tr").textContent : "";})()') or ''
    ok('with Show test venues ticked it is back, tagged "Test by name"', 'Test by name' in tb, tb)
    S.js(sid, 'document.getElementById("showTest").click(); true')
    S.until(sid, '![].some.call(document.querySelectorAll("#venueRows .vn"), function(e){return e.textContent==="Test Bravo Bar";})', 10)
    errs = S.js(sid, 'JSON.stringify(window.__errs||[])')
    ok('no script error on the page', errs == '[]', errs)
    S.close_tab(tid)

    print('\nRow 949-shoulds (review 949-final2 S-A): at 390 px the Quiet rows stack, so nothing needs a sideways swipe')
    tid, sid = S.open('/app/hq.html?as=admin', 390, 844, mobile=True)
    S.until(sid, '!!document.querySelector(\'#hqNav button[data-pane="quiet"]\')', 20)
    time.sleep(1.0)
    S.js(sid, 'document.querySelector(\'#hqNav button[data-pane="quiet"]\').click(); true')
    S.until(sid, 'document.querySelectorAll("#quietRows tr b").length >= 4', 20)
    time.sleep(0.5)
    st = S.json(sid, 'JSON.stringify((function(){var t=document.querySelector("#paneQuiet table"),w=t.parentNode,td=document.querySelector("#quietRows td[data-q]");'
                     'return {tsw:t.scrollWidth,wcw:w.clientWidth,wsw:w.scrollWidth,th:getComputedStyle(document.querySelector("#paneQuiet thead")).display,'
                     'td:getComputedStyle(td).display,before:getComputedStyle(td,"::before").content,q:td.getAttribute("data-q")};})())', {}) or {}
    ok('the Quiet table fits its box at 390 px (no sideways swipe inside it) and the heading row is hidden',
       st.get('wsw', 1e9) <= st.get('wcw', 0) and st.get('tsw', 1e9) <= st.get('wcw', 0) + 1 and st.get('th') == 'none', st)
    ok('each venue is a stacked card: cells one under another, each saying what it is ("Quiet for: ...")',
       st.get('td') == 'block' and st.get('q') == 'Quiet for' and ('Quiet for' in str(st.get('before')) or 'attr(data-q)' in str(st.get('before'))), st)
    bt = S.json(sid, 'JSON.stringify((function(){var vw=document.documentElement.clientWidth,bs=[].slice.call(document.querySelectorAll("#quietRows button"));'
                     'return {n:bs.length,out:bs.filter(function(b){var r=b.getBoundingClientRect();return r.width<=0||r.left<0||r.right>vw+1;}).length,'
                     'hist:[].filter.call(document.querySelectorAll("#quietRows tr.histrow"),function(r){return r.hidden&&r.offsetHeight>0;}).length,'
                     'page:[document.documentElement.scrollWidth,vw]};})())', {}) or {}
    ok('every button (Contacted, Details, History, View as) is on screen at 390 px, with no page sideways scroll',
       bt.get('n', 0) >= 16 and bt.get('out') == 0 and len(bt.get('page', [])) == 2 and bt['page'][0] <= bt['page'][1], bt)
    ok('a closed History row stays hidden in the stacked layout', bt.get('hist') == 0, bt)
    shot(sid, 'hq-quiet-stacked-390')
    S.close_tab(tid)

    print('\nRow 949-final2 (review 949b-fix S1): at 390 px, every player count failing, the Quiet warning reads without a sideways swipe')
    S.W.missing('vp_players', True)      # every player count fails (404), as a column or permission change would
    tid, sid = S.open('/app/hq.html?as=admin', 390, 844, mobile=True)
    S.until(sid, '!!document.querySelector(\'#hqNav button[data-pane="quiet"]\')', 20)
    time.sleep(1.0)
    # Row 949-shoulds (review 949-final2 S-D, S-C): BEFORE the tab is opened, the page-load writer already says "at least",
    # and the Venues section up top keeps the mark.
    S.until(sid, '/^[0-9]+[+]$|^[?]$/.test(' + BADGE_JS % 'quiet' + ')', 15)
    pre = badge(sid, 'quiet')
    ok('S-D: on page load, before the Quiet tab is opened, its badge says "at least" (N+) during the count outage',
       re.match(r'^[0-9]+\+$', pre or '') is not None, pre)
    vsec = S.js(sid, '(function(){var b=document.querySelector("#hqGroups [data-group=venues] .hdbadge");return b ? (b.hidden ? "hidden" : b.textContent) : "none";})()')
    ok('S-C: the Venues section badge carries the same "at least" mark, not a bare number', vsec == pre, [vsec, pre])
    S.js(sid, 'document.querySelector(\'#hqNav button[data-pane="quiet"]\').click(); true')
    S.until(sid, '(function(){var m=document.getElementById("quietMsg"); return !!m && !m.hidden && /could not be checked/.test(m.textContent);})()', 20)
    time.sleep(0.5)
    msg = S.js(sid, '(document.getElementById("quietMsg")||{}).textContent||""') or ''
    ok('the warning says how many venues could not be checked, in the block above the table',
       re.match(r'^\d+ venues? could not be checked for players, so some quiet venues may be missing\. Refresh to try again\.$', msg) is not None, msg)
    geo = S.json(sid, 'JSON.stringify((function(){var m=document.getElementById("quietMsg"),p=document.getElementById("quietPanel");if(!m||!p)return {missing:true};var r=m.getBoundingClientRect();'
                      'return {sw:m.scrollWidth,cw:m.clientWidth,left:Math.round(r.left),right:Math.round(r.right),vw:document.documentElement.clientWidth,'
                      'above:!!(m.compareDocumentPosition(p) & 4),inTable:!!m.closest("table"),rows:/could not be checked|Good sign/.test(document.getElementById("quietRows").textContent)};})())', {}) or {}
    ok('the warning block wraps inside its own width (scrollWidth <= clientWidth) and sits inside the screen',
       geo.get('sw', 1e9) <= geo.get('cw', 0) and geo.get('left', -1) >= 0 and geo.get('right', 1e9) <= geo.get('vw', 0) + 1, geo)
    ok('it is above the table and not inside it, and no table cell repeats it', geo.get('above') is True and geo.get('inTable') is False and geo.get('rows') is False, geo)
    pg = S.json(sid, 'JSON.stringify([document.documentElement.scrollWidth, document.documentElement.clientWidth])', []) or []
    ok('no sideways scroll on the page at 390 px', len(pg) == 2 and pg[0] <= pg[1], pg)
    # Row 949-final2 (review 949b-fix S3): the tab badge is a floor ("N+") during the outage, never dropped to nothing.
    S.until(sid, '/^[0-9]+[+]$|^[?]$/.test(' + BADGE_JS % 'quiet' + ')', 15)
    ok('the Quiet tab badge says "at least" (N+) while venues could not be checked, not a bare count or nothing',
       re.match(r'^[0-9]+\+$', badge(sid, 'quiet') or '') is not None, badge(sid, 'quiet'))
    shot(sid, 'hq-quiet-warning-390')
    S.close_tab(tid)

    print('\nRow 949-shoulds (review 949-final2 S-B): the whole Quiet route failing is "?", never no badge')
    S.W.missing('vp_players', False)
    S.W.missing('vp_sessions', True)     # the sessions read fails, so the Worker answers 503 for the whole route
    tid, sid = S.open('/app/hq.html?as=admin', 390, 844, mobile=True)
    S.until(sid, '!!document.querySelector(\'#hqNav button[data-pane="quiet"]\')', 20)
    S.until(sid, BADGE_JS % 'quiet' + '==="?"', 20)
    ok('on page load, the Quiet tab badge is "?" while the route errors (it was missing, which read as nobody to chase)', badge(sid, 'quiet') == '?', badge(sid, 'quiet'))
    vsec = S.js(sid, '(function(){var b=document.querySelector("#hqGroups [data-group=venues] .hdbadge");return b ? (b.hidden ? "hidden" : b.textContent) : "none";})()')
    ok('and the Venues section badge says "?" too, shown', vsec == '?', vsec)
    S.js(sid, 'document.querySelector(\'#hqNav button[data-pane="quiet"]\').click(); true')
    S.until(sid, '(function(){var m=document.getElementById("quietMsg"); return !!m && !m.hidden && /Could not read the sessions/.test(m.textContent);})()', 20)
    time.sleep(0.5)
    ok('after opening the tab: the error is said in the block and the badge is still "?"',
       'Could not read the sessions' in (S.js(sid, 'document.getElementById("quietMsg").textContent') or '') and badge(sid, 'quiet') == '?', badge(sid, 'quiet'))
    shot(sid, 'hq-quiet-route-error-390')
    S.close_tab(tid)
    S.W.missing('vp_sessions', False)
finally:
    S.close()

total = PASS[0] + FAIL[0]
print('')
print('%d of %d checks passed' % (PASS[0], total))
EXPECTED = 41
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
sys.exit(1 if FAIL[0] else 0)
