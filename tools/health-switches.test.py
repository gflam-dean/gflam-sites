#!/usr/bin/env python3
"""tools/health-switches.py and tools/switch-expect.json, driven OFFLINE with the /health answers a switched, unswitched,
old, broken or leaking production would give (7 Dec 2026, R1 of cloudflare-settings-answers-2dec.md).

The live probe only ever sees today's answer, so every way it can go wrong is handed to it here (the house pattern of
switched-on.test.py and redirect-verdict.test.py). No network: get() is a stub that records what it was asked. Also
holds the REAL table to its contract and checks release-check.py calls the judge in its live half.

Run: python3 tools/health-switches.test.py
"""
import importlib.util, io, json, os, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('health_switches', os.path.join(ROOT, 'tools', 'health-switches.py'))
hs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hs)

bad = 0
ran = 0


def check(name, cond, detail=''):
    global bad, ran
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (('   ' + str(detail)) if detail and not cond else ''))
    if not cond:
        bad += 1


API, SMS, GAME = hs.HEALTH['venueplay-api'], hs.HEALTH['venueplay-sms'], hs.HEALTH['venueplay-game']
OFF = {'offer_start': False, 'sms_hook_binding': False, 'turnstile_secret': False, 'closed_dates': False,
       'whats_new': False, 'cancel_confirm_email': False,   # + the two Tue 15 switches (trial-merge 5h)
       'monthly_email': False}   # 28 Dec 2026: MONTHLY_EMAIL (Jobs row 677), off until Dean's yes
# 15 Dec 2026 (R7 patch): video slides is a WORD, not true/false; the bucket is not bound live (deploy-api/wrangler.toml).
API_OFF = dict(OFF, video_slides='no_bucket')
GAME_OFF = {'lapsed_screens': False}
# 10 Dec 2026 (main, Dean's yes 'Add the Cloudflare settings'): the host switch-on window turned the free start,
# the SMS hook binding and the Turnstile secret on, and the hook's caps on. The real table now says so.
# 21 Dec 2026 (R12 live): VPA_CLOSED_DATES is set on venueplay-api (Dean: Good Friday and Christmas Day), so closed_dates is ON in the table.
# 22 Dec 2026 (INBOX 1323 (3)): main switched CANCEL_CONFIRM_EMAIL on live, so cancel_confirm_email is ON in the table.
TODAY_API = dict(API_OFF, offer_start=True, sms_hook_binding=True, turnstile_secret=True, closed_dates=True, cancel_confirm_email=True)


def api_body(switches=None, status_ok=True, drop=False):
    d = {'worker': 'venueplay-api', 'build': '7 Dec 2026, 10:00 · 0123abcd', 'ok': status_ok, 'missing': [] if status_ok else ['STRIPE_SECRET_KEY'],
         'can': {'sms': True, 'email': True, 'cardLinks': True, 'unsubscribe': True}}
    if not drop:
        d['switches'] = dict(API_OFF) if switches is None else switches
    return json.dumps(d)


def sms_body(caps='watch', store=True, drop=False):
    d = {'ok': True, 'build': '7 Dec 2026, 10:00 · 4567cdef', 'providers': {'mobilemessage': True, 'clicksend': False}}
    if not drop:
        d['caps'] = caps
        d['caps_store'] = store
    return json.dumps(d)


def game_body(switches=None, drop=False):
    d = {'worker': 'venueplay-game', 'host_login': 'public keys only', 'build': '7 Dec 2026, 10:00 · 89ab0123', 'ok': True,
         'missing': [], 'venue_code_clashes': 0}
    if not drop:
        d['switches'] = dict(GAME_OFF) if switches is None else switches
    return json.dumps(d)


def world(api=None, sms=None, api_status=200, sms_status=200, game=None, game_status=200):
    asked = []

    def get(url):
        asked.append(url)
        if url == GAME:
            return game_status, game_body() if game is None else game
        if url == API:
            return api_status, api_body() if api is None else api
        if url == SMS:
            return sms_status, sms_body() if sms is None else sms
        raise AssertionError('asked for ' + url)
    return get, asked


def table_file(obj):
    fd, p = tempfile.mkstemp(suffix='.json')
    with os.fdopen(fd, 'w') as f:
        f.write(obj if isinstance(obj, str) else json.dumps(obj))
    return p


def real_table():
    return json.load(io.open(hs.TABLE, encoding='utf-8'))


def with_expect(worker, name, value):
    t = real_table()
    t['switches'][worker][name]['expect'] = value
    return table_file(t)


def fails(lines):
    return [l for l in lines if l[0] == 'fail']


def kinds(lines):
    return [l[0] for l in lines]


print('1. the real table')
table, errors = hs.load_table()
check('tools/switch-expect.json loads with no error', errors == [], errors)
check('it holds an expectation for every switch /health shows, and only those',
      {w: sorted(v) for w, v in table.items()} == {w: sorted(v) for w, v in hs.KNOWN.items()}, table)
check("today's plan (10 Dec host switch-on): free start, hook binding, Turnstile on; the rest off", table.get('venueplay-api') == TODAY_API, table.get('venueplay-api'))
check("today's plan (10 Dec host switch-on): the hook's caps on, the caps store set", table.get('venueplay-sms') == {'caps': 'on', 'caps_store': True}, table.get('venueplay-sms'))
check("today's plan (trial-merge 5h): the game Worker's lapsed_screens off", table.get('venueplay-game') == GAME_OFF, table.get('venueplay-game'))
raw = real_table()
check('every switch row says what setting it is and since when (the comment per switch)',
      all(isinstance(r.get('setting'), str) and len(r['setting']) > 10 and isinstance(r.get('since'), str) and len(r['since']) > 5
          for w in raw['switches'].values() for r in w.values()))
check('the table says how to change it at a release', 'same commit' in raw.get('_how_to_change', '').lower())

get, _ = world(api=api_body(TODAY_API), sms=sms_body(caps='on'))
check('today (10 Dec): live as switched on matches the real table, all green', fails(hs.run(get)) == [], hs.run(get))
get, _ = world()
check('today (10 Dec): live all off against the real table is red (the window undone outside the plan)', len(fails(hs.run(get))) == 6, fails(hs.run(get)))   # 21 Dec: closed_dates is the fifth; 22 Dec: cancel_confirm_email the sixth (both ON in the real table now)

# From here on the gate's logic is proved against a FIXED fixture: the 7 Dec all-off plan (main 1161/1182),
# so these checks do not change each time a real switch goes on.
BASE_T = real_table()
for _k in ('offer_start', 'sms_hook_binding', 'turnstile_secret', 'closed_dates', 'cancel_confirm_email'):
    BASE_T['switches']['venueplay-api'][_k]['expect'] = False
BASE_T['switches']['venueplay-sms']['caps']['expect'] = 'watch'
BASE = table_file(BASE_T)
_real_run = hs.run
hs.run = lambda get, path=BASE: _real_run(get, path)


def real_table():
    return json.loads(json.dumps(BASE_T))


print('\n2. today: live matches the plan')
get, asked = world()
lines = hs.run(get)
check('everything as planned: no fail, no note', fails(lines) == [] and 'note' not in kinds(lines), lines)
check('one ok line per switch plus the table line', kinds(lines).count('ok') == 1 + 11, kinds(lines))   # 28 Dec: monthly_email is the eleventh
check('it asked the three /health addresses and nothing else', sorted(asked) == sorted([API, SMS, GAME]), asked)
check('the game Worker is asked at its own address (release-check.py VP_GAME)', GAME == 'https://game.venueplay.com.au/health')
check('the hook is asked where deploy-worker.py proves it', SMS == 'https://venueplay-sms.dean-tindale.workers.dev/health')

print('\n3. a switch changed outside the plan is RED, named')
for name in sorted(OFF):
    sw = dict(API_OFF)
    sw[name] = True
    get, _ = world(api=api_body(sw))
    f = fails(hs.run(get))
    check('%s on live while the plan says off: red, and the line names it (offer_start also reds the open start)' % name,
          len(f) == (2 if name == 'offer_start' else 1) and name in f[0][1] and 'LIVE says %s=true' % name in f[0][2] and 'expects false' in f[0][2], f)
get, _ = world(sms=sms_body(caps='off'))
f = fails(hs.run(get))
check('caps off while the plan says watch: red, named', len(f) == 1 and 'caps' in f[0][1] and '"off"' in f[0][2] and '"watch"' in f[0][2], f)
get, _ = world(sms=sms_body(store=False))
f = fails(hs.run(get))
check('caps_store false while the plan says true (the store taken off): red, named', len(f) == 1 and 'caps_store' in f[0][1] and 'expects true' in f[0][2], f)
get, _ = world(game=game_body({'lapsed_screens': True}))
f = fails(hs.run(get))
check('lapsed_screens on live while the plan says off: red, named', len(f) == 1 and 'lapsed_screens' in f[0][1] and 'LIVE says lapsed_screens=true' in f[0][2], f)

print('\n3b. video slides (15 Dec 2026, R7 patch): one word, no_bucket / off / pilot / on, never a venue id')
check("today's plan: video_slides no_bucket (the VP_VIDEOS binding is commented out in deploy-api/wrangler.toml)",
      table.get('venueplay-api', {}).get('video_slides') == 'no_bucket'
      and '# binding = "VP_VIDEOS"' in io.open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'deploy-api', 'wrangler.toml'), encoding='utf-8').read())
check('KNOWN names video_slides as a word switch, and the words are exactly the four the Worker says',
      hs.KNOWN['venueplay-api'].get('video_slides') == 'video' and tuple(hs.VIDEO_WORDS) == ('no_bucket', 'off', 'pilot', 'on'))
src = io.open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), encoding='utf-8').read()
check("the Worker's /health puts vpbVideoSwitchState(env) under video_slides, and the function returns only those four words",
      'video_slides: vpbVideoSwitchState(env)\n' in src
      and sorted(set(__import__('re').findall(r"return '([a-z_]+)';", src[src.index('function vpbVideoSwitchState('):src.index('function vpbVideoKey(')]))) == sorted(hs.VIDEO_WORDS))
for w in ('off', 'pilot', 'on'):
    get, _ = world(api=api_body(dict(API_OFF, video_slides=w)))
    f = fails(hs.run(get))
    check('video_slides %s live while the plan says no_bucket: red, named' % w,
          len(f) == 1 and 'video_slides' in f[0][1] and ('LIVE says video_slides="%s"' % w) in f[0][2] and 'expects "no_bucket"' in f[0][2], f)
p = with_expect('venueplay-api', 'video_slides', 'pilot')
get, _ = world(api=api_body(dict(API_OFF, video_slides='pilot')))
check('the plan says pilot and live says pilot: green', fails(hs.run(get, p)) == [], hs.run(get, p))
get, _ = world()
f = fails(hs.run(get, p))
check('the plan says pilot and live is still no_bucket (the binding not made): red, named', len(f) == 1 and 'video_slides' in f[0][1] and 'expects "pilot"' in f[0][2], f)
os.unlink(p)
VID = '60000000-0000-4000-8000-0000000000' + '01'
for leak in (VID, [VID], VID + ',' + VID, '1', True, 2, {'pilot': [VID]}):
    get, _ = world(api=api_body(dict(API_OFF, video_slides=leak)))
    lines = hs.run(get)
    f = fails(lines)
    check('video_slides carrying %s instead of a word: red, and never printed' % type(leak).__name__ + ('' if leak not in ('1',) else " ('1')"),
          len(f) == 1 and 'video_slides' in f[0][1] and 'never a value' in f[0][2] and all(VID not in ' '.join(map(str, l)) for l in lines), f)
get, _ = world(api=api_body(OFF))
f = fails(hs.run(get))
check('a build with the six switches but no video_slides: red, the answer lost a switch', len(f) == 1 and 'video_slides' in f[0][1] and 'lost' in f[0][2], f)
for bad_expect in ('yes', True, 'pilot:3', None):
    t = real_table()
    t['switches']['venueplay-api']['video_slides']['expect'] = bad_expect
    p = table_file(t)
    get, _ = world()
    f = fails(hs.run(get, p))
    check('a table expecting video_slides = %r: red on the table line' % (bad_expect,),
          any(l[1] == 'tools/switch-expect.json is a whole table' and 'video_slides' in l[2] for l in f), f)
    os.unlink(p)

print('\n4. the plan says on and live is not: RED (the case the table is for after a switch-on)')
p = with_expect('venueplay-api', 'turnstile_secret', True)
get, _ = world()
f = fails(hs.run(get, p))
check('turnstile_secret expected on, live off: red, named', len(f) == 1 and 'turnstile_secret' in f[0][1] and 'expects true' in f[0][2], f)
sw = dict(API_OFF)
sw['turnstile_secret'] = True
get, _ = world(api=api_body(sw))
check('and once live is on too: green', fails(hs.run(get, p)) == [], hs.run(get, p))
os.unlink(p)
t = real_table()
t['switches']['venueplay-sms']['caps']['expect'] = 'on'
t['switches']['venueplay-sms']['caps_store']['expect'] = True
p = table_file(t)
get, _ = world(sms=sms_body(caps='on', store=False))
f = fails(hs.run(get, p))
check("caps on and store planned, live has no store: caps_store red ('on' then refuses nothing)",
      len(f) == 2 and 'caps_store' in f[0][1] and 'has its store' in f[1][1], f)
get, _ = world(sms=sms_body(caps='on', store=True))
check('and with the store set: green', fails(hs.run(get, p)) == [])
os.unlink(p)
get, _ = world(sms=sms_body(caps='on', store=True))
f = fails(hs.run(get))
check('caps switched on live (store set), plan says watch: red once, named', len(f) == 1 and 'caps is as planned' in f[0][1], f)
get, _ = world(sms=sms_body(caps='on', store=False))
f = fails(hs.run(get))
check('caps switched on live and the store taken off: red three times (two mismatches and the empty on)',
      len(f) == 3 and 'caps is as planned' in f[0][1] and 'caps_store is as planned' in f[1][1] and 'has its store' in f[2][1], f)
t = real_table()
t['switches']['venueplay-sms']['caps']['expect'] = 'on'
t['switches']['venueplay-sms']['caps_store']['expect'] = False
p = table_file(t)
get, _ = world(sms=sms_body(caps='on', store=False))
f = fails(hs.run(get, p))
check('a table expecting caps on with no store is itself red', any('caps on with no caps store' in l[2] for l in f), f)
os.unlink(p)

print("\n4b. the free start on while the SMS caps are not 'on': RED whatever the table says (main 1182 (3))")
START = dict(API_OFF)
START['offer_start'] = True
p = with_expect('venueplay-api', 'offer_start', True)
get, _ = world(api=api_body(START))
f = fails(hs.run(get, p))
check('offer_start on as planned, caps watch: red once, naming BOTH switches',
      len(f) == 1 and 'offer_start' in f[0][1] and 'caps' in f[0][1] and 'venueplay-api offer_start is true' in f[0][2]
      and 'venueplay-sms caps is "watch"' in f[0][2], f)
get, _ = world(api=api_body(START), sms=sms_body(caps='off'))
f = fails(hs.run(get, p))
check('offer_start on, caps off: red (caps mismatch and the open start)', len(f) == 2 and any('has its ceiling' in l[1] and '"off"' in l[2] for l in f), f)
t = real_table()
t['switches']['venueplay-api']['offer_start']['expect'] = True
t['switches']['venueplay-sms']['caps']['expect'] = 'on'
p2 = table_file(t)
get, _ = world(api=api_body(START), sms=sms_body(caps='on'))
check('offer_start on with caps on and its store, both planned: green', fails(hs.run(get, p2)) == [], hs.run(get, p2))
get, _ = world(api=api_body(START), sms=sms_body(caps='on', store=False))
f = fails(hs.run(get, p2))
check('caps on with no store under an open start: the store line is red, the ceiling line is not doubled',
      any('has its store' in l[1] for l in f) and not any('has its ceiling' in l[1] for l in f), f)
os.unlink(p2)
get, _ = world(api=api_body(START), sms=sms_body(drop=True))
f = fails(hs.run(get, p))
check('offer_start on, the hook an old build (caps unreadable): red, the ceiling cannot be shown',
      len(f) == 1 and 'has its ceiling' in f[0][1] and 'not readable' in f[0][2], f)
check('an unreachable hook under an open start: red for the hook AND the ceiling', len(fails(hs.run(lambda u: (200, api_body(START)) if u == API else ((200, game_body()) if u == GAME else (_ for _ in ()).throw(OSError('x'))), p))) == 2)
get, _ = world(api=api_body(START), sms=sms_body(caps='https://store-z9.example'))
lines = hs.run(get, p)
check('caps carrying a value under an open start: the ceiling is red and the value is never printed',
      any('has its ceiling' in l[1] for l in fails(lines)) and all('store-z9' not in ' '.join(map(str, l)) for l in lines), lines)
os.unlink(p)
get, _ = world(api=api_body(START))
f = fails(hs.run(get))
check('offer_start switched on live outside the plan (caps watch): red twice, the mismatch and the open start',
      len(f) == 2 and 'offer_start is as planned' in f[0][1] and 'has its ceiling' in f[1][1], f)
get, _ = world()
check("today (start off, caps watch): no ceiling line at all", not any('ceiling' in l[1] for l in hs.run(get)))

print('\n5. an old build, a broken answer, a leak')
get, _ = world(api=api_body(drop=True), sms=sms_body(drop=True), game=game_body(drop=True))
lines = hs.run(get)
check('a build older than the answers: a note per Worker, never red', fails(lines) == [] and kinds(lines).count('note') == 3, lines)
get, _ = world(api=api_body(status_ok=False), api_status=503)
check('the api answering 503 (a vital secret missing) still has its switches judged', fails(hs.run(get)) == [] and kinds(hs.run(get)).count('ok') == 12)   # 28 Dec: + monthly_email
get, _ = world(api='<html>error 1101</html>', api_status=500)
f = fails(hs.run(get))
check('an error page instead of /health: red', len(f) == 1 and 'HTTP 500' in f[0][2] and 'not JSON' in f[0][2], f)
get, _ = world(sms='{}', sms_status=404)
check('a 404 from the hook: red', len(fails(hs.run(get))) == 1)


def boom(url):
    raise OSError('no route')


check('an unreachable Worker: red for all three, no exception', len(fails(hs.run(boom))) == 3)
LEAK = 'whsec_' + 'TOPSECRET42'
sw = dict(API_OFF)
sw['turnstile_secret'] = LEAK
get, _ = world(api=api_body(sw))
f = fails(hs.run(get))
check('a switch carrying a VALUE instead of true/false: red', len(f) == 1 and 'never a value' in f[0][2], f)
check('and the value is not repeated in any line the gate prints', all(LEAK not in ' '.join(map(str, l)) for l in hs.run(get)))
get, _ = world(sms=sms_body(caps='https://store-x.example'))
lines = hs.run(get)
check('caps carrying anything but on/watch/off: red, value not printed',
      len(fails(lines)) == 1 and all('store-x' not in ' '.join(map(str, l)) for l in lines), lines)
sw = dict(API_OFF)
sw['prospect_process'] = False
get, _ = world(api=api_body(sw))
f = fails(hs.run(get))
check('a switch /health shows that the table does not know: red, named', len(f) == 1 and 'prospect_process' in f[0][1], f)
sw = dict(API_OFF)
del sw['closed_dates']
get, _ = world(api=api_body(sw))
f = fails(hs.run(get))
check('a switch that vanished from a build that has the others: red', len(f) == 1 and 'closed_dates' in f[0][1] and 'lost' in f[0][2], f)
get, _ = world(api=json.dumps({'worker': 'venueplay-api', 'switches': ['offer_start']}))
check('switches that are not an object: red', len(fails(hs.run(get))) == 1)

print('\n6. a broken table is red, never silently green')
for why, obj in (('not JSON', '{nope'),
                 ('no switches object', {'x': 1}),
                 ('a switch missing', (lambda t: (t['switches']['venueplay-api'].pop('closed_dates'), t)[1])(real_table())),
                 ('an expect of the wrong kind', (lambda t: (t['switches']['venueplay-api']['offer_start'].__setitem__('expect', 'false'), t)[1])(real_table())),
                 ('a caps mode that is not a mode', (lambda t: (t['switches']['venueplay-sms']['caps'].__setitem__('expect', 'onn'), t)[1])(real_table())),
                 ('an unknown switch', (lambda t: (t['switches']['venueplay-api'].__setitem__('vpb_self_restart', {'expect': False}), t)[1])(real_table())),
                 ('an unknown Worker', (lambda t: (t['switches'].__setitem__('venueplay-nope', {}), t)[1])(real_table())),
                 ('the game Worker missing', (lambda t: (t['switches'].pop('venueplay-game'), t)[1])(real_table()))):
    p = table_file(obj)
    get, _ = world()
    f = fails(hs.run(get, p))
    check('table with %s: red on the table line' % why, any(l[1] == 'tools/switch-expect.json is a whole table' for l in f), f)
    os.unlink(p)

print('\n7. the command line and the gate')
check('--help is help', hs.parse_cmdline(['--help']) == 'help' and hs.parse_cmdline(['-h']) == 'help')
check('any other word is refused before a request', hs.parse_cmdline(['--go']) == 2 and hs.parse_cmdline(['x']) == 2)
check('no word goes on', hs.parse_cmdline([]) == 0)
rc = io.open(os.path.join(ROOT, 'tools', 'release-check.py'), encoding='utf-8').read()
live = rc[rc.index('def live_half('):]
check("release-check.py's live half calls the judge", '            health_switches_are_as_planned()\n' in live)
body = rc[rc.index('def health_switches_are_as_planned('):rc.index('def founding_windows_are_open(')]
check('and it loads tools/health-switches.py and turns a fail into a red ok() and a note into a note',
      "'health-switches.py'" in body and 'hs.run(lambda u: get(u)[:2])' in body and "kind == 'ok'" in body and 'note(label, detail)' in body)

print('')
print(('%d OF %d FAILED' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if bad else 0)
