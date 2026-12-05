#!/usr/bin/env python3
"""ARE THE FOUR SWITCHES DEAN SAID YES TO ON 2 DEC ACTUALLY ON, AND IS THEIR WIRING STILL THERE? (INBOX 1029)

    python3 tools/switched-on.py                    report: wiring judged, each switch said (on / off / not visible yet)
    VP_EXPECT_ON=turnstile,closed,countdown python3 tools/switched-on.py
                                                    the same, and a named switch that is not on is a FAIL
    python3 tools/switched-on.py --help             this, and nothing else

READ ONLY. Public GETs of public pages and public Worker routes, the same ones any visitor's browser makes. No key, no
login, no POST, no database, nothing written anywhere. It never posts a start (a real start makes a row and sends a text).

THE FOUR (Dean, 2 Dec 2026; ~/venue-enrich/builds/cloudflare-settings-answers-2dec.md):
  start      the no-card "Have a play" start: the offer page (/nsw, which every /offer-<month> serves) carries the start
             form, its script and its robot-check box; /quick carries its own. Whether the start is switched ON is not
             visible from outside (it needs SEND_SMS_HOOK_URL + SEND_SMS_HOOK_SECRET, and only a real POST tells): the
             wiring is judged, the switch is reported as "not visible". It can never be expected.
  turnstile  the robot check: the home page and the offer page carry both guard scripts (contact, checkout) and the
             contact widget box; /help/config answers {"turnstile": <site key>} (on) or {"turnstile": null} (off). The
             secret cannot be seen from outside.
  closed     Christmas closed date (VPA_CLOSED_DATES=2026-12-25): /help/closure answers null until 7 days before the
             first closed date, so before Fri 18 Dec it is "not visible yet". INSIDE the window (18 to 27 Dec) a null
             or a closure that does not name 25 Dec is a FAIL whether or not it is expected: that is the window it exists for.
  countdown  the raffle countdown: the raffle console's default (cdOn:true / cdOn:false in /app/raffle/host.html). A
             venue's own saved choice is in the database and is not read here.

THE GATE. tools/release-check.py --live calls run() with no expectations, straight after a release's deploy and before
main has set anything, so a switch that is simply not on yet is a note there, never red; broken wiring is red.

COMMAND LINE: --help or -h prints this and exits 0; anything else exits 2, before any request is made.
House rules: no em dashes.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

SITE = 'https://venueplay.com.au'
API = 'https://api.venueplay.com.au'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'

# Dean, 26 Nov (INBOX 863) and 2 Dec (INBOX 1029): 25 Dec only. The Worker shows the notice from 7 days before the first
# closed date (VPA_CLOSURE_LEAD_DAYS) until the first open weekday after it (back_on, Mon 28 Dec).
CLOSED_EXPECTED = ['2026-12-25']
CLOSED_WINDOW = ('2026-12-18', '2026-12-28')   # [from, to): inside it /help/closure MUST name every date above

EXPECTABLE = ('turnstile', 'closed', 'countdown')

# What each page must carry. Exact strings from the repo's own pages (nsw.html, index.html, quick.html).
START_MARKS = ('id="st-form"', 'src="/app/vp-start.js"', 'id="st-ts"')
QUICK_MARKS = ('src="/app/vp-quick.js"', 'id="qTs"')
GUARD_MARKS = ('src="/app/vp-contact-guard.js"', 'src="/app/vp-checkout-guard.js"', 'data-ct-ts', 'id="ct-form"', 'id="vp-form"')

SITEKEY_RE = re.compile(r'^[0-9A-Za-z_-]{10,100}$')
YMD_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
CD_RE = re.compile(r'\bcdOn:(true|false)\b')


def parse_cmdline(argv):
    """0 = go on, 'help' = print the doc, 2 = refuse. Read before anything else."""
    if any(a in ('--help', '-h') for a in argv):
        return 'help'
    return 2 if argv else 0


def expectations(env_value):
    """VP_EXPECT_ON as a set; an unknown name is an error (a typo must not silently expect nothing)."""
    names = [x.strip().lower() for x in str(env_value or '').split(',') if x.strip()]
    bad = [n for n in names if n not in EXPECTABLE]
    return set(names), bad


def marks_verdict(status, body, marks):
    """None when the page answered 200 and carries every mark, else what is wrong."""
    if status != 200:
        return 'answered %s, not 200' % status
    missing = [m for m in marks if m not in (body or '')]
    if missing:
        return 'missing ' + ', '.join(missing)
    return None


def sitekey_verdict(status, body):
    """('on' | 'off', problem). /help/config answers {"turnstile": "<key>"} or {"turnstile": null}."""
    if status != 200:
        return 'off', '/help/config answered %s, not 200' % status
    try:
        j = json.loads(body)
    except Exception:
        return 'off', '/help/config did not answer JSON'
    if not isinstance(j, dict) or 'turnstile' not in j:
        return 'off', '/help/config has no "turnstile" field'
    k = j['turnstile']
    if k is None:
        return 'off', None
    if isinstance(k, str) and SITEKEY_RE.match(k):
        return 'on', None
    return 'off', '/help/config hands out a site key that cannot be one (%r)' % (str(k)[:24],)


def closure_verdict(status, body, today):
    """('on' | 'off' | 'unknown', problem). today is Brisbane's YYYY-MM-DD."""
    if status != 200:
        return 'unknown', '/help/closure answered %s, not 200' % status
    try:
        j = json.loads(body)
    except Exception:
        return 'unknown', '/help/closure did not answer JSON'
    if not isinstance(j, dict) or 'closure' not in j:
        return 'unknown', '/help/closure has no "closure" field'
    c = j['closure']
    inside = CLOSED_WINDOW[0] <= today < CLOSED_WINDOW[1]
    if c is None:
        return ('off' if inside else 'unknown'), None
    if not isinstance(c, dict):
        return 'unknown', 'closure is not an object'
    dates, back, text = c.get('dates'), c.get('back_on'), c.get('text')
    if not (isinstance(dates, list) and dates and all(isinstance(d, str) and YMD_RE.match(d) for d in dates)):
        return 'unknown', 'closure dates are not a list of YYYY-MM-DD'
    if not (isinstance(back, str) and YMD_RE.match(back)):
        return 'unknown', 'closure back_on is not a YYYY-MM-DD'
    if not (isinstance(text, str) and text.startswith('We are closed on ')):
        return 'unknown', 'closure text is not the Worker\'s sentence'
    if inside and [d for d in CLOSED_EXPECTED if d not in dates]:
        return 'off', None   # a closure, but not the one Dean asked for: judged as "not on" by run()
    return 'on', None


def countdown_verdict(status, body):
    """('on' | 'off', problem). The raffle console's own default, cdOn:true or cdOn:false."""
    if status != 200:
        return 'off', '/app/raffle/host.html answered %s, not 200' % status
    found = CD_RE.findall(body or '')
    if len(found) != 1:
        return 'off', 'the raffle console has %d cdOn defaults, not 1: re-aim this check' % len(found)
    return ('on' if found[0] == 'true' else 'off'), None


def today_brisbane(now=None):
    return time.strftime('%Y-%m-%d', time.gmtime((time.time() if now is None else now) + 10 * 3600))


def run(get, today, expect):
    """Every judgement, as (kind, label, detail): kind is 'ok', 'fail' or 'note'. get(url) -> (status, body)."""
    out = []

    def judge(label, problem, detail=''):
        out.append(('fail', label, problem) if problem else ('ok', label, detail))

    def switch(name, label, state, how_seen, must=False):
        if state == 'on':
            out.append(('ok', label, 'on' + (' (' + how_seen + ')' if how_seen else '')))
        elif state == 'off' and must:
            out.append(('fail', label, 'NOT on (%s) inside the Christmas window: VPA_CLOSED_DATES on venueplay-api must be %s'
                        % (how_seen or state, ','.join(CLOSED_EXPECTED))))
        elif state == 'off' and name in expect:
            out.append(('fail', label, 'NOT on (%s), and VP_EXPECT_ON names it' % (how_seen or state)))
        else:
            out.append(('note', label, '%s: not judged (VP_EXPECT_ON does not name it)' % (how_seen or state)))

    s, b = get(SITE + '/nsw')
    judge('the offer page carries the free start form, its script and its robot-check box', marks_verdict(s, b, START_MARKS))
    judge('the offer page carries the contact and checkout robot-check scripts and the contact widget box', marks_verdict(s, b, GUARD_MARKS))
    s, b = get(SITE + '/')
    judge('the home page carries the contact and checkout robot-check scripts and the contact widget box', marks_verdict(s, b, GUARD_MARKS))
    s, b = get(SITE + '/quick')
    judge('/quick carries its start script and its robot-check box', marks_verdict(s, b, QUICK_MARKS))
    out.append(('note', 'the free start switch (SEND_SMS_HOOK_URL + SECRET)', 'not visible from outside: Dean\'s phone test proves it'))

    s, b = get(API + '/help/config?brand=venueplay')
    state, problem = sitekey_verdict(s, b)
    judge('/help/config answers a site key or null, never an error', problem)
    if not problem:
        switch('turnstile', 'the robot check site key (TURNSTILE_SITEKEY)', state, 'key handed out' if state == 'on' else 'turnstile: null')

    s, b = get(API + '/help/closure')
    state, problem = closure_verdict(s, b, today)
    judge('/help/closure answers a well-formed closure, or null outside the Christmas window', problem)
    if not problem:
        names = []
        try:
            names = (json.loads(b).get('closure') or {}).get('dates') or []
        except Exception:
            pass
        switch('closed', 'the Christmas closed date (VPA_CLOSED_DATES)', state,
               'names ' + ','.join(CLOSED_EXPECTED) if state == 'on' else
               ('not visible until %s' % CLOSED_WINDOW[0] if state == 'unknown' else
                ('closure names ' + ','.join(names) if names else 'closure: null')),
               must=CLOSED_WINDOW[0] <= today < CLOSED_WINDOW[1])

    s, b = get(SITE + '/app/raffle/host.html')
    state, problem = countdown_verdict(s, b)
    judge('the raffle console has one countdown default to read', problem)
    if not problem:
        switch('countdown', 'the raffle countdown default for a venue that never chose', state,
               'cdOn:true' if state == 'on' else 'cdOn:false')
    return out


class _Follow308(urllib.request.HTTPRedirectHandler):
    def http_error_308(self, req, fp, code, msg, headers):
        return self.http_error_301(req, fp, 301, msg, headers)


def http_get(url, timeout=20):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    try:
        with urllib.request.build_opener(_Follow308).open(req, timeout=timeout) as r:
            return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')
    except Exception as e:
        return 0, str(e)


def main(argv):
    p = parse_cmdline(argv)
    if p == 'help':
        print(__doc__)
        return 0
    if p:
        print('switched-on.py takes no arguments (VP_EXPECT_ON in the environment names what must be on). Nothing was asked.')
        return 2
    expect, bad = expectations(os.environ.get('VP_EXPECT_ON', ''))
    if bad:
        print('VP_EXPECT_ON names %s; the switches are %s. Nothing was asked.' % (', '.join(bad), ', '.join(EXPECTABLE)))
        return 2
    rows = run(http_get, today_brisbane(), expect)
    fails = 0
    for kind, label, detail in rows:
        print('  %-4s %s  %s' % (kind.upper() if kind != 'ok' else 'ok', label, detail))
        fails += kind == 'fail'
    print('\n%s' % ('%d FAILED' % fails if fails else 'every judged line is right'))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
