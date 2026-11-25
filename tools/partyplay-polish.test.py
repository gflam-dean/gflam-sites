#!/usr/bin/env python3
"""PARTYPLAY LOOK PASS (INBOX 798.D, audit builds/partyplay-audit-798-26nov.md, items A1 A2 A4 A6 A7 B9 B14).

Reads the pages (no browser, no network). The look at 320 and 375 wide is a screenshot check
(builds/partyplay-polish-798-26nov/).

  A1  /play: the "Try again" link on the lost-connection screen is styled (not the browser blue)
  A2  /play: a guest coming back to a party the Worker says has finished is shown the join form
      with the Worker's words and the saved token dropped; nothing else (a live party, a not-started
      party, a network failure) is touched
  A4  /run: Games and Open the screen stay hidden until a code and key are held
  A6  /host and /run: a dropped connection says plain words, never "Failed to fetch"
  A7  /play, /tv, /run: a long unbroken name wraps instead of running off the screen
  B9  /play: the answer a guest tapped is kept and put back after a reload (same question only)
  B14 names in ranked rows are wrapped in <bdi> on /play, /run, /tv
  no long dash in what this change added

Run from the repo root:  python3 tools/partyplay-polish.test.py
"""
import io, json, os, re, sys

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


play, host, run, tv = (read('partyplay/' + n + '.html') for n in ('play', 'host', 'run', 'tv'))
PLAIN = 'We could not reach the game. Check your wifi and try again.'

# A1
check('A1 /play styles the Try again link on the waiting screen',
      re.search(r'\.waiting a\{[^}]*color:var\(--pink\)', play) is not None)

check('A1 /run Try again link (the error screen) is styled like the page buttons',
      re.search(r'\.gate a\.retry\{[^}]*background:var\(--pink\)', run) is not None and 'class="retry" href=' in run)

# A7
check('A7 /play waiting name wraps', re.search(r'\.waiting \.who\{[^}]*overflow-wrap:anywhere', play) is not None)
check('A7 /play leaderboard NAME wraps and may shrink', re.search(r'\.lb div span\{[^}]*min-width:0;overflow-wrap:anywhere', play) is not None)
check('A7 /play leaderboard SCORE never shrinks (a long name must not stack the score)', re.search(r'\.lb div b\{[^}]*flex:none', play) is not None
      and not re.search(r'\.lb div\{[^}]*overflow-wrap', play))
check('A7 /play secret word wraps', re.search(r'\.secret \.word\{[^}]*overflow-wrap:anywhere', play) is not None)
check('A7 /tv name chips wrap', re.search(r'\.who span\{[^}]*overflow-wrap:anywhere', tv) is not None)

# A6
for nm, src in (('host', host), ('run', run)):
    m = re.search(r'function api\([^)]*\)\{.*?\n  \}|function api\([^)]*\)\{[^\n]*\n[^\n]*\n[^\n]*', src, re.S)
    body = m.group(0) if m else ''
    check('A6 /%s api() turns a dropped connection into plain words' % nm,
          '.catch(' in body and PLAIN in body, body[:200])

# A4
check('A4 /run top buttons start hidden', re.search(r'id="topbtns"[^>]*display:none', run) is not None)
check('A4 /run shows them only once a code and key are held (in load() after the guard)',
      re.search(r'function load\(\)\{\s*if\(!CODE\|\|!KEY\)\{ signIn\(\); return; \}[^}]*?\$\("topbtns"\)\.style\.display\s*=\s*"flex"', run, re.S) is not None)

# A2
check('A2 /play api() keeps the status on a refused answer', re.search(r'e\.status\s*=\s*r\.status', play) is not None)
m = re.search(r'rejoin:true[^\n]*\n(.*?)\n    \}\);', play, re.S)
blk = m.group(1) if m else ''
check('A2 the rejoin catch handles a finished party only', 'finished' in blk and 'joinScreen(' in blk and 'e.status === 403' in blk, blk[:300])
check('A2 it drops the saved token and hangs up', 'delete' in blk and 'token' in blk and 'hangUp()' in blk and 'hideCamera()' in blk, blk[:300])

# B9
check('B9 /play keeps the tapped answer', re.search(r'localStorage\.setItem\("ppAns:"', play) is not None)
check('B9 /play puts it back only for the same question', re.search(r'ppAns:[^\n]*\n?[^\n]*', play) is not None and
      re.search(r'\.i\s*===\s*Q\.i\s*&&[^;\n]*\.q\s*===\s*Q\.q', play) is not None)

# B6 / B7
check('B6 /host Edit and Remove buttons are 44px tall', re.search(r'\.game button\{[^}]*min-height:44px', host) is not None)
check('B6 /run Games and Open the screen are 44px tall', re.search(r'\.tvbtn\{[^}]*min-height:44px', run) is not None)
check('B6 /play camera close button is 44px', re.search(r'\.recx\{[^}]*width:44px;height:44px', play) is not None)
check('B7 /play question counter is 14px', re.search(r'\.qn2\{[^}]*font-size:14px', play) is not None)
check('B7 /host pill is 14px', re.search(r'\.pill\{[^}]*font-size:14px', host) is not None)

# B9 follow-ups (review 26 Nov): a saved answer must not outlive its question, and a restore must be retryable
check('B9 the saved answer is cleared on result, final, lobby and a new bingo game',
      all(re.search(r'm\.t === "%s"\)\{[^\n]*\n?[^\n]*clearAns\(\)' % k, play) for k in ('result', 'final', 'lobby', 'bingo')))
check('B9 clearAns() removes the ppAns key', re.search(r'function clearAns\(\)\{[^}]*removeItem\("ppAns:"', play) is not None)
check('B9 a restored answer is sent again (now if live, else when the channel comes up)',
      re.search(r'_ppLive && window\._ppSend\) window\._ppSend\(\{ t:"answer"', play) is not None
      and re.search(r'Q && Q\.resend && Q\.mine != null', play) is not None)
check('A2 a 403 for another reason (not started) cannot drop the player: the test is on the word finished',
      re.search(r'e\.status === 403 && /finished/i\.test', play) is not None)

# B14
for nm, src in (('play', play), ('run', run), ('tv', tv)):
    check('B14 /%s ranked names are in <bdi>' % nm, 'esc(r.name)' not in src and 'bdi(r.name)' in src)
    check('B14 /%s defines bdi()' % nm, re.search(r"function bdi\(s\)\{\s*return '<bdi>'\s*\+\s*esc\(s\)\s*\+\s*'</bdi>';\s*\}", src) is not None)

added = re.findall(r'[^\n]*(?:ppAns|bdi|topbtns|We could not reach the game|has finished)[^\n]*', play + host + run + tv)
check('no long dash in the lines this change added', added != [] and not re.search('[—–]', ' '.join(added)), added[:2])

print('')
print(('%d FAILED, %d run' % (fails, ran)) if fails else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if fails else 0)
