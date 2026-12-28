#!/usr/bin/env python3
"""IS EVERY SWITCH THE WORKERS' /health SHOWS IN THE STATE THE RELEASE PLAN EXPECTS? (7 Dec 2026, R1 of
~/venue-enrich/builds/cloudflare-settings-answers-2dec.md)

    python3 tools/health-switches.py           read both /health answers, compare with tools/switch-expect.json
    python3 tools/health-switches.py --help    this, and nothing else

READ ONLY. Three public GETs (venueplay-api, venueplay-sms and venueplay-game /health), the same any browser can make. No key, no
login, no POST, nothing written. Exit 0 = every switch as planned, 1 = a FAIL line (a bad table included), 2 = a bad command line.

WHAT /health SAYS (true/false only, never a value; the sms caps mode is the word the hook acts on; video slides one word):
  venueplay-api   switches: { offer_start, sms_hook_binding, turnstile_secret, closed_dates, whats_new, cancel_confirm_email,
                              monthly_email (28 Dec 2026),
                              video_slides: 'no_bucket' | 'off' | 'pilot' | 'on' }   (15 Dec 2026; never the venue ids)
  venueplay-sms   caps: 'on' | 'watch' | 'off',  caps_store: true | false
  venueplay-game  switches: { lapsed_screens }

THE TABLE (tools/switch-expect.json) holds one 'expect' per switch. RED: a switch whose live state differs (named,
with live and expected); a switch /health shows that the table does not know; a table switch /health does not
show from a build that otherwise has the answers; a value of the wrong kind (a /health that started to say MORE
than on/off is a leak and is red). NOTE (not red): a deployed build that predates the answers entirely, so the gate
straight after the first deploy of an older Worker is not red for it; the build-stamp line already says which copy
is running. A table that is itself wrong (unknown Worker or switch, missing or wrong-kind 'expect') is red.
TWO BUILT-IN REDS, whatever the table says: caps 'on' with no caps store (on refuses nothing), and venueplay-api
offer_start true while venueplay-sms caps is not 'on' (the free start open with no SMS ceiling; main 1182 (3)).

tools/release-check.py --live calls run(); tools/health-switches.test.py proves it offline.
COMMAND LINE: --help or -h prints this and exits 0; anything else exits 2, before any request is made.
House rules: no em dashes.
"""
import io
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TABLE = os.path.join(ROOT, 'tools', 'switch-expect.json')

HEALTH = {
    'venueplay-api': 'https://api.venueplay.com.au/health',
    # The hook has no custom domain; deploy-worker.py proves it at the same workers.dev name (HEALTH_HOST).
    'venueplay-sms': 'https://venueplay-sms.dean-tindale.workers.dev/health',
    # The game Worker's own address (release-check.py VP_GAME); its switches since trial-merge 5h (LAPSED_SCREENS, row 255).
    'venueplay-game': 'https://game.venueplay.com.au/health',
}
CAPS_MODES = ('on', 'watch', 'off')
# The api Worker's video slides (vpbVideoSwitchState, 15 Dec 2026): VP_VIDEOS not bound, bound and VPA_VIDEO_SLIDES off,
# a pilot list (WHICH venues never shown), or exactly '1' (every venue).
VIDEO_WORDS = ('no_bucket', 'off', 'pilot', 'on')
# Every switch /health can show, and the kind of answer it is. One place: the table and the answers are both judged
# against this, so a new switch on /health is red here until it is named here AND given an expectation.
KNOWN = {
    'venueplay-api': {'offer_start': 'bool', 'sms_hook_binding': 'bool', 'turnstile_secret': 'bool', 'closed_dates': 'bool',
                      'whats_new': 'bool', 'cancel_confirm_email': 'bool', 'monthly_email': 'bool', 'video_slides': 'video'},
    'venueplay-sms': {'caps': 'mode', 'caps_store': 'bool'},
    'venueplay-game': {'lapsed_screens': 'bool'},
}


def parse_cmdline(argv):
    """0 = go on, 'help' = print the doc, 2 = refuse. Read before anything else."""
    if any(a in ('--help', '-h') for a in argv):
        return 'help'
    return 2 if argv else 0


def right_kind(kind, v):
    if kind == 'bool':
        return v is True or v is False
    if kind == 'video':
        return isinstance(v, str) and v in VIDEO_WORDS
    return isinstance(v, str) and v in CAPS_MODES


def kind_words(kind):
    return {'bool': 'true or false', 'video': '/'.join(VIDEO_WORDS)}.get(kind, '/'.join(CAPS_MODES))


def load_table(path=TABLE):
    """(table {worker: {switch: expected}}, [errors]). Every KNOWN switch must have a right-kind 'expect'."""
    try:
        raw = json.load(io.open(path, encoding='utf-8'))
    except Exception as e:
        return {}, ['the table %s does not read as JSON: %s' % (os.path.basename(path), str(e)[:80])]
    sw = raw.get('switches') if isinstance(raw, dict) else None
    if not isinstance(sw, dict):
        return {}, ['the table has no "switches" object']
    errors, table = [], {}
    for worker in sorted(sw):
        if worker not in KNOWN:
            errors.append('the table names a Worker /health does not answer for: %s' % worker)
    for worker, kinds in sorted(KNOWN.items()):
        rows = sw.get(worker)
        if not isinstance(rows, dict):
            errors.append('the table has no switches for %s' % worker)
            continue
        table[worker] = {}
        for name in sorted(rows):
            if name not in kinds:
                errors.append('the table names a switch %s /health does not show: %s' % (worker, name))
        for name, kind in sorted(kinds.items()):
            row = rows.get(name)
            if not isinstance(row, dict) or 'expect' not in row:
                errors.append('the table has no expectation for %s %s' % (worker, name))
            elif not right_kind(kind, row['expect']):
                errors.append('the table expects %s %s = %r, which is not %s' % (
                    worker, name, row['expect'], kind_words(kind)))
            else:
                table[worker][name] = row['expect']
    sms = table.get('venueplay-sms', {})
    if sms.get('caps') == 'on' and sms.get('caps_store') is False:
        errors.append('the table expects caps on with no caps store: on refuses nothing without the store '
                      '(expect caps_store true in the same change)')
    return table, errors


def answers(worker, d):
    """The switches part of a parsed /health body: {name: value} or None when this build predates them."""
    if worker in ('venueplay-api', 'venueplay-game'):
        s = d.get('switches')
        return None if s is None else s
    got = {k: d[k] for k in ('caps', 'caps_store') if k in d}
    return got or None


def shown(v):
    return json.dumps(v)


def judge(worker, status, body, table):
    """[(kind, label, detail)] for one Worker's /health. kind is 'ok', 'fail' or 'note'."""
    out = []
    head = '%s switches' % worker
    try:
        d = json.loads(body or '')
    except Exception:
        d = None
    # venueplay-api answers 503 when a vital secret is missing and still says everything (worker_health reds that);
    # its switches are judged either way. Anything else that is not JSON is red.
    if not isinstance(d, dict) or status not in (200, 503):
        return [('fail', '%s: /health answered' % head, '/health answered HTTP %s%s, so no switch can be read'
                 % (status, '' if isinstance(d, dict) else ' and not JSON'))]
    got = answers(worker, d)
    if got is None:
        return [('note', head, 'this deployed build predates the switch answers (R1, 7 Dec): deploy it and this is a '
                 'straight yes or no')]
    if not isinstance(got, dict):
        return [('fail', '%s: /health shows them as an object' % head, 'switches is %s, not an object' % type(got).__name__)]
    kinds = KNOWN[worker]
    for name in sorted(got):
        if name not in kinds:
            out.append(('fail', '%s: %s is a switch the table knows' % (head, name),
                        '/health shows %s, which tools/switch-expect.json and KNOWN do not name: give it an '
                        'expectation (or take it off /health)' % name))
    for name, kind in sorted(kinds.items()):
        label = '%s %s is as planned' % (worker, name)
        if name not in got:
            out.append(('fail', label, '/health no longer shows %s: the answer lost a switch' % name))
            continue
        v = got[name]
        if not right_kind(kind, v):
            # Never print the value: a /health that started to carry a real setting must not put it in the gate log.
            out.append(('fail', label, '/health shows %s as a %s, not %s: it must say on/off only, never a value'
                        % (name, type(v).__name__, 'true/false' if kind == 'bool' else 'a mode word')))
            continue
        if name not in table.get(worker, {}):
            continue   # the table error is already red
        want = table[worker][name]
        if v == want:
            out.append(('ok', label, '%s, as expected' % shown(v)))
        else:
            out.append(('fail', label, 'LIVE says %s=%s but tools/switch-expect.json expects %s: either the switch was '
                        'changed outside the plan (set it back) or the plan changed (change the table in the same commit)'
                        % (name, shown(v), shown(want))))
    # Whatever the table says: caps 'on' with no store is a switch that looks on and refuses nothing (sms-hook.js
    # smsgCapsMode / smsgHasStore: no store = store=none decision=send). Never green.
    if worker == 'venueplay-sms' and got.get('caps') == 'on' and got.get('caps_store') is False:
        out.append(('fail', '%s: caps on has its store' % head,
                    'SMS_CAPS is on but SUPABASE_URL + SUPABASE_SERVICE_KEY are not both set on venueplay-sms, '
                    'so the caps count nothing and refuse nothing'))
    return out


def readable(worker, status, body):
    """The switches dict judge() would read from this answer, or None (error page, old build, not an object)."""
    try:
        d = json.loads(body or '')
    except Exception:
        return None
    if not isinstance(d, dict) or status not in (200, 503):
        return None
    got = answers(worker, d)
    return got if isinstance(got, dict) else None


def start_has_ceiling(seen):
    """Whatever the table says: the free start sending codes (api offer_start true) while the hook's caps are not
    'on' is the window INBOX 5716 said to close in the same Cloudflare window (main 1182 (3)). [] unless the start
    is on. Caps not readable (old build, error, a value) counts as not on: the ceiling cannot be shown."""
    api = seen.get('venueplay-api')
    if not api or api.get('offer_start') is not True:
        return []
    sms = seen.get('venueplay-sms') or {}
    caps = sms.get('caps')
    if caps == 'on':
        return []
    said = shown(caps) if caps in CAPS_MODES else 'not readable'   # never print a value that is not a mode word
    return [('fail', 'venueplay-api offer_start has its ceiling (venueplay-sms caps on)',
             'venueplay-api offer_start is true (the free start sends codes) but venueplay-sms caps is %s, not "on": '
             'nothing refuses a pumped number. Set SMS_CAPS=on (with its store) on venueplay-sms in the same window, '
             'or take the start off' % said)]


def run(get, path=TABLE):
    """Every line, table first. get(url) -> (status, body), and is the only way out of this function."""
    table, errors = load_table(path)
    out = [('fail', 'tools/switch-expect.json is a whole table', e) for e in errors]
    if not errors:
        out.append(('ok', 'tools/switch-expect.json is a whole table', '%d switches' % sum(len(v) for v in table.values())))
    seen = {}
    for worker in sorted(HEALTH):
        try:
            status, body = get(HEALTH[worker])
        except Exception as e:
            status, body = 'unreachable (%s)' % type(e).__name__, ''
        out.extend(judge(worker, status, body, table))
        seen[worker] = readable(worker, status, body)
    out.extend(start_has_ceiling(seen))
    return out


def http_get(url, timeout=20):
    req = urllib.request.Request(url, headers={'User-Agent': 'venueplay-health-switches/1.0'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')


def main(argv):
    c = parse_cmdline(argv)
    if c == 'help':
        print(__doc__)
        return 0
    if c == 2:
        print('health-switches.py takes no arguments (only --help); nothing was asked.')
        return 2
    lines = run(http_get)
    for kind, label, detail in lines:
        print('  %-5s %s   %s' % (kind.upper(), label, detail))
    return 1 if any(k == 'fail' for k, _, _ in lines) else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
