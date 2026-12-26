#!/usr/bin/env python3
"""Cloudflare Access service token in tools/canary-night.py (26 Dec 2026), offline with a fake HTTP layer.

  HEADERS   CF_ACCESS_CLIENT_ID + CF_ACCESS_CLIENT_SECRET set -> every staging-host request carries CF-Access-Client-Id and
            CF-Access-Client-Secret; never a live host, Supabase, or any non-venueplay host
  PAIR      only one of the two -> NOT RUN naming both, no request made; neither -> today's behaviour, no header
  SECRET    the secret is never printed (output, errors, a crash in the HTTP layer)
  WALL      a staging 302 to cloudflareaccess.com (or Access HTML) stops with the Access message
"""
import importlib.util, io, os, sys
from contextlib import redirect_stdout

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('canary_night_acc', os.path.join(HERE, 'canary-night.py'))
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)
N = {'ok': 0, 'fail': 0}


def ok(what, cond, extra=''):
    N['ok' if cond else 'fail'] += 1
    print(('  ok   ' if cond else '  FAIL ') + what + (('   ' + str(extra)[:300]) if (not cond and extra != '') else ''), flush=True)


SECRET = 'sekret-VALUE-9f3a1c'
CID = 'abc123.access'
ENV = {'TEST_SUPABASE_URL': 'https://%s.supabase.co' % C.TEST_REF, 'TEST_SERVICE_KEY': 'svc-test', 'TEST_ANON_KEY': 'anon-test',
       'NEW_SUPABASE_URL': 'https://%s.supabase.co' % C.LIVE_REF, 'NEW_SERVICE_KEY': 'svc-live', 'NEW_ANON_KEY': 'anon-live',
       'VP_CANARY_HOST_MOBILE': '0491 570 050', 'VP_CANARY_HOST_OTP': '135790'}
BOTH = dict(ENV, CF_ACCESS_CLIENT_ID=CID, CF_ACCESS_CLIENT_SECRET=SECRET)


def run(env, opener, argv=('--target', 'staging')):
    out = io.StringIO()
    calls = []

    def op(m, u, b, h):
        calls.append((u, dict(h)))
        return opener(m, u, b, h)
    lines = []
    with redirect_stdout(out):
        rc = C.main(list(argv), env=env, opener=op, say=lines.append)
    return rc, calls, '\n'.join(lines) + out.getvalue()


def plain(m, u, b, h):
    return 200, {'ok': True}


# HEADERS: staging
rc, calls, out = run(BOTH, plain)
stg = [(u, h) for u, h in calls if C.is_staging_host(C.urllib.parse.urlparse(u).hostname)]
ok('HEADERS: the canary made staging requests', len(stg) > 0, calls)
ok('HEADERS: every staging request carries both Access headers',
   all(h.get('CF-Access-Client-Id') == CID and h.get('CF-Access-Client-Secret') == SECRET for u, h in stg), stg)
ok('HEADERS: no other request (Supabase) carries them',
   all('CF-Access-Client-Id' not in h and 'CF-Access-Client-Secret' not in h for u, h in calls if (u, h) not in stg), calls)
ok('SECRET: never printed on a normal run', SECRET not in out, out[-300:])

# HEADERS: never live, never foreign
cfg = C.target_config('staging', BOTH)
net = C.Net(cfg, plain)
seen = []
net.opener = lambda m, u, b, h: seen.append((u, h)) or (200, {})
net('GET', 'https://game-staging.venueplay.com.au/health')
ok('HEADERS: game-staging gets them', 'CF-Access-Client-Id' in seen[-1][1])
net('GET', 'https://api-staging.venueplay.com.au/x') if False else None
for host in ('https://game.venueplay.com.au/health', 'https://api.venueplay.com.au/x', 'https://venueplay.com.au/', 'https://example.com/',
             'https://game-staging.example.com/'):
    n = len(seen)
    try:
        net('GET', host)
    except C.NotRun:
        pass
    ok('HEADERS: %s is refused or sent without the token' % host, len(seen) == n or all('CF-Access-Client-Id' not in h for u, h in seen[n:]), seen[n:])
# a live-target config can never carry the token, even if the env has it
lcfg = C.target_config('live', BOTH, live_ok=True)
ok('HEADERS: a live config drops the token', lcfg['access'] is None, lcfg.get('access'))
lcfg['access'] = (CID, SECRET)          # even forced on, live hosts are not staging hosts
lnet = C.Net(lcfg, plain)
lseen = []
lnet.opener = lambda m, u, b, h: lseen.append(h) or (200, {})
try:
    lnet('GET', 'https://game.venueplay.com.au/health')
except C.NotRun:
    pass
ok('HEADERS: live game host never gets the token', all('CF-Access-Client-Id' not in h and 'CF-Access-Client-Secret' not in h for h in lseen), lseen)
ok('HEADERS: host test is staging-only', [C.is_staging_host(h) for h in ('game-staging.venueplay.com.au', 'staging.venueplay.com.au',
   'game.venueplay.com.au', 'api.venueplay.com.au', 'venueplay.com.au', 'game-staging.evil.com', 'evil-staging.example.com')]
   == [True, True, False, False, False, False, False])

# PAIR
for label, e in (('id only', dict(ENV, CF_ACCESS_CLIENT_ID=CID)), ('secret only', dict(ENV, CF_ACCESS_CLIENT_SECRET=SECRET))):
    rc, calls, out = run(e, plain)
    ok('PAIR: %s -> NOT RUN, exit 2' % label, rc == 2 and 'NOT RUN' in out, [rc, out])
    ok('PAIR: %s -> names both vars' % label, 'CF_ACCESS_CLIENT_ID' in out and 'CF_ACCESS_CLIENT_SECRET' in out, out)
    ok('PAIR: %s -> no request made' % label, calls == [], calls)
    ok('SECRET: %s -> secret not printed' % label, SECRET not in out, out)
rc, calls, out = run(ENV, plain)
ok('PAIR: neither -> requests go out with no Access header',
   len(calls) > 0 and all('CF-Access-Client-Id' not in h and 'CF-Access-Client-Secret' not in h for u, h in calls), calls[:2])

# SECRET: a crashing HTTP layer that quotes its headers
def boom(m, u, b, h):
    raise RuntimeError('failed with headers %r' % (h,))
rc, calls, out = run(BOTH, boom)
ok('SECRET: an error that quotes the headers is masked', SECRET not in out and rc in (1, 2), [rc, out[-300:]])
try:
    C.Net(C.target_config('staging', BOTH), boom)('GET', 'https://game-staging.venueplay.com.au/health')
    err = ''
except Exception as e:
    err = str(e)
ok('SECRET: str(error) never contains the secret', err != '' and SECRET not in err, err)
try:
    C.target_config('staging', dict(ENV, CF_ACCESS_CLIENT_SECRET=SECRET))
    err = ''
except C.NotRun as e:
    err = str(e)
ok('SECRET: the only-one error does not contain the secret', err != '' and SECRET not in err, err)

# WALL
MSG = 'Staging is behind Cloudflare Access: set CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET (service token), or add this Mac\'s IP to the Access policy'
for label, resp in (('302 to cloudflareaccess.com', (302, 'Location: https://gflam.cloudflareaccess.com/cdn-cgi/access/login/game-staging.venueplay.com.au')),
                    ('Access sign-in HTML', (200, '<!DOCTYPE html><title>Sign in ・ Cloudflare Access</title>'))):
    for env, tag in ((ENV, 'no token'), (BOTH, 'token set')):
        rc, calls, out = run(env, lambda m, u, b, h, resp=resp: resp)
        ok('WALL: %s (%s) stops with the Access message, exit 2' % (label, tag), rc == 2 and MSG in out, [rc, out[-300:]])
        ok('WALL: %s (%s) is not a vague health RED' % (label, tag), 'RED' not in out, out[-300:])
        ok('SECRET: wall output never has the secret (%s)' % tag, SECRET not in out)

total = N['ok'] + N['fail']
if N['fail']:
    print('\n%d of %d CHECKS FAILED' % (N['fail'], total))
    sys.exit(1)
print('\nALL %d CHECKS PASSED' % total)
