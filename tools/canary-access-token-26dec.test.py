#!/usr/bin/env python3
"""Cloudflare Access service token in tools/canary-night.py (26 Dec 2026), offline with a fake HTTP layer.

  HEADERS   CF_ACCESS_CLIENT_ID + CF_ACCESS_CLIENT_SECRET set -> every staging-host request carries CF-Access-Client-Id and
            CF-Access-Client-Secret; never a live host, Supabase, or any non-venueplay host
  PAIR      only one of the two -> NOT RUN naming both, no request made; neither -> today's behaviour, no header
  SECRET    the secret is never printed (output, errors, a crash in the HTTP layer)
  WALL      a staging 302 to cloudflareaccess.com (or Access HTML) stops with the Access message
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import importlib.util, io, os, sys, urllib.parse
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
   'game.venueplay.com.au', 'api.venueplay.com.au', 'venueplay.com.au', 'game-staging.evil.com', 'evil-staging.example.com', 'game-staging.venueplay.com.au.evil.com')]
   == [True, True, False, False, False, False, False, False])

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


# ---- review round 2 (26 Dec): redirects, header injection, redaction, network errors
import http.server, threading, urllib.request

SEEN = {'b': [], 'a': []}


def serve(kind, target=None, body=b'', code=200):
    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            SEEN[kind].append({k.lower(): v for k, v in self.headers.items()})
            self.send_response(code)
            if target:
                self.send_header('Location', target())
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass
    srv = http.server.HTTPServer(('127.0.0.1', 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


TOK = {'CF-Access-Client-Id': CID, 'CF-Access-Client-Secret': SECRET}
srv_b = serve('b')
srv_a = serve('a', target=lambda: 'http://127.0.0.1:%d/stolen' % srv_b.server_port, code=302)
try:
    C.Net._urllib('GET', 'http://127.0.0.1:%d/health' % srv_a.server_port, None, dict(TOK))
    err = None
except C.NotRun as e:
    err = str(e)
ok('REDIRECT: a redirect off a staging request with the token is refused (NotRun), naming the target host only', err and '127.0.0.1' in err and SECRET not in err, err)
ok('REDIRECT: the second server never received the request or either header', SEEN['b'] == [], SEEN['b'])
ok('REDIRECT: the first server did see the token (the test is real)', SEEN['a'] and SEEN['a'][0].get('cf-access-client-secret') == SECRET, SEEN['a'])
req = urllib.request.Request('https://game-staging.venueplay.com.au/health', headers=dict(TOK))
try:
    C._NoAccessRedirect().redirect_request(req, None, 302, 'Found', {}, 'http://game-staging.venueplay.com.au/health')
    err = None
except C.NotRun as e:
    err = str(e)
ok('REDIRECT: https to http (same host) is refused', err is not None, err)
try:
    C._NoAccessRedirect().redirect_request(req, None, 302, 'Found', {}, 'https://api-staging.venueplay.com.au/x')
    err = None
except C.NotRun as e:
    err = str(e)
ok('REDIRECT: even a staging-to-staging redirect is refused with the token', err is not None, err)
SEEN['b'].clear()
srv_w = serve('a', target=lambda: 'https://gflam.cloudflareaccess.com/cdn-cgi/access/login/x', code=302)
st, data = C.Net._urllib('GET', 'http://127.0.0.1:%d/health' % srv_w.server_port, None, dict(TOK))
ok('REDIRECT: the Access-wall 302 is still reported, not followed', st == 302 and 'cloudflareaccess.com' in str(data), [st, data])
# without a token the old behaviour: the handler does not refuse an ordinary redirect
srv_a2 = serve('a', target=lambda: 'http://127.0.0.1:%d/ok' % srv_b.server_port, code=302)
SEEN['b'].clear()
C.Net._urllib('GET', 'http://127.0.0.1:%d/health' % srv_a2.server_port, None, {'X-T': '1'})
ok('REDIRECT: no token set -> redirects are followed as before', len(SEEN['b']) == 1 and 'cf-access-client-secret' not in SEEN['b'][0], SEEN['b'])
# a late Access marker in a long body
srv_l = serve('a', body=(b'x' * 2000 + b'<title>Cloudflare Access</title>'), code=403)
st, data = C.Net._urllib('GET', 'http://127.0.0.1:%d/health' % srv_l.server_port, None, dict(TOK))
ok('WALL: an Access marker after 300 chars is still seen', 'Cloudflare Access' in str(data), str(data)[-80:])

# header injection
for var in ('CF_ACCESS_CLIENT_SECRET', 'CF_ACCESS_CLIENT_ID'):
    for bad in ('good\r\nX-Evil: 1', 'good\nx', 'ab cd', ' lead', 'trail ', 'caf\u00e9', 'tab\there', 'del\x7fx', 'semi;colon', 'quo"te'):
        e = dict(BOTH)
        e[var] = bad
        rc, calls, out = run(e, plain)
        ok('INJECT: %s=%r -> NOT RUN naming the variable, exit 2, no request' % (var, bad), rc == 2 and var in out and calls == [], [rc, out, calls])
        ok('INJECT: %s=%r -> value not printed' % (var, bad), bad not in out and 'X-Evil' not in out, out)

# redaction forms
TRICKY = "q'u\"o\\te9f3a"
forms = [TRICKY, repr(TRICKY)[1:-1], str(TRICKY.encode())[2:-1], TRICKY.encode().hex(), urllib.parse.quote(TRICKY, safe='')]
ok('SECRET: redact() removes plain, repr, bytes, hex and url forms', all(TRICKY[:3] not in C.redact('x %s y' % f, [TRICKY]) or f not in C.redact('x %s y' % f, [TRICKY]) for f in forms)
   and all(f not in C.redact('x %s y' % f, [TRICKY]) for f in forms), [C.redact('x %s y' % f, [TRICKY]) for f in forms])

# echo bodies and network errors
rc, calls, out = run(BOTH, lambda m, u, b, h: (500, 'echo ' + h.get('CF-Access-Client-Secret', '')))
ok('SECRET: a response body that echoes the secret is redacted in the RED line', SECRET not in out and rc == 1, [rc, out[-200:]])
rc, calls, out = run(BOTH, lambda m, u, b, h: (200, {'ok': True, 'build': SECRET}))
ok('SECRET: a build string that is the secret is redacted too', SECRET not in out, out[-200:])
# the one path Net does not mask at source: a Red / NotRun raised inside the HTTP layer is passed on as it is, so the
# mask on what the canary says is what holds the secret back
def redraw(m, u, b, h):
    raise C.Red('refused with headers %r' % (h,))
rc, calls, out = run(BOTH, redraw)
ok('SECRET: a Red from the HTTP layer that quotes the headers is masked in what is printed', SECRET not in out and '***' in out and rc == 1, [rc, out[-200:]])
def neterr(m, u, b, h):
    raise OSError('connection reset ' + repr(h))
rc, calls, out = run(BOTH, neterr)
ok('NETWORK: with a token set a network error is NOT RUN (exit 2), not RED', rc == 2 and 'NOT RUN' in out and SECRET not in out, [rc, out[-200:]])
try:
    run(ENV, neterr)
    unchanged = False
except OSError:
    unchanged = True
ok('NETWORK: with no token set it is unchanged (the raw error propagates as before)', unchanged)
rep = os.path.join(HERE, '..', '.canary-acc-report.tmp.json')
try:
    rc, calls, out = run(BOTH, lambda m, u, b, h: (500, 'echo ' + h.get('CF-Access-Client-Secret', '')), ('--target', 'staging', '--report', rep))
    ok('SECRET: the --report file never holds the secret', SECRET not in open(rep).read(), '')
finally:
    if os.path.exists(rep):
        os.remove(rep)


# ---- review round 3: mask BEFORE any cut; report; one source for both vars
for pad in (0, 1, 50, 57, 100, 114, 115, 116, 119, 120, 150, 250, 290, 295, 299, 300, 400):
    for shape in ('str', 'dict'):
        body = 'x' * pad + SECRET
        resp = (500, body) if shape == 'str' else (200, {'ok': False, 'build': body})
        rc, calls, out = run(BOTH, lambda m, u, b, h, resp=resp: resp)
        leak = [SECRET[:n] for n in (4,) if SECRET[:n] in out or SECRET[-n:] in out]
        ok('CUT: secret at offset %d (%s body) leaves no piece of it in the output' % (pad, shape), not leak, [leak, out[-200:]])
# every form, in the --report file
rep = os.path.join(HERE, '..', '.canary-acc-report2.tmp.json')
try:
    rc, calls, out = run(BOTH, lambda m, u, b, h: (500, 'x' * 100 + SECRET + ' ' + repr(SECRET) + ' ' + SECRET.encode().hex()),
                         ('--target', 'staging', '--report', rep))
    txt = open(rep).read()
    ok('REPORT: the --report file was written', 'calls' in txt and '"exit"' in txt, txt[:100])
    ok('REPORT: the file holds no form of the secret and no 4-char piece',
       not any(f in txt for f in (SECRET, repr(SECRET)[1:-1], SECRET.encode().hex(), urllib.parse.quote(SECRET, safe=''), SECRET[:4], SECRET[-4:])), txt[-300:])
finally:
    if os.path.exists(rep):
        os.remove(rep)
# one source
import tempfile
kf = tempfile.NamedTemporaryFile('w', suffix='.env', delete=False)
kf.write('\n'.join('%s=%s' % kv for kv in ENV.items()) + '\nCF_ACCESS_CLIENT_ID=fileid\nCF_ACCESS_CLIENT_SECRET=filesecret\n')
kf.close()
saved = {k: os.environ.get(k) for k in ('VP_CANARY_ENV_FILE', 'CF_ACCESS_CLIENT_ID', 'CF_ACCESS_CLIENT_SECRET')}
try:
    os.environ['VP_CANARY_ENV_FILE'] = kf.name
    os.environ.pop('CF_ACCESS_CLIENT_ID', None)
    os.environ.pop('CF_ACCESS_CLIENT_SECRET', None)
    rc, calls, out = run(None, plain)
    ok('SOURCE: nothing in the environment -> both from the file', calls and calls[0][1].get('CF-Access-Client-Id') == 'fileid' and calls[0][1].get('CF-Access-Client-Secret') == 'filesecret', calls[:1])
    os.environ['CF_ACCESS_CLIENT_ID'] = 'envid'
    rc, calls, out = run(None, plain)
    ok('SOURCE: only the ID in the environment -> fail closed (never ID from env + secret from file), no request',
       rc == 2 and calls == [] and 'CF_ACCESS_CLIENT_SECRET' in out and 'filesecret' not in out, [rc, calls[:1], out])
    os.environ['CF_ACCESS_CLIENT_SECRET'] = 'envsecret'
    rc, calls, out = run(None, plain)
    ok('SOURCE: both in the environment -> both from the environment', calls and calls[0][1].get('CF-Access-Client-Id') == 'envid' and calls[0][1].get('CF-Access-Client-Secret') == 'envsecret', calls[:1])
finally:
    for k, v in saved.items():
        if v is None:
            os.environ.pop(k, None)
        else:
            os.environ[k] = v
    os.unlink(kf.name)

total = N['ok'] + N['fail']
if N['fail']:
    print('\n%d of %d CHECKS FAILED' % (N['fail'], total))
    sys.exit(1)
print('\nALL %d CHECKS PASSED' % total)
