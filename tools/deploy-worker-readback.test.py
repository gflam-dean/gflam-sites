#!/usr/bin/env python3
"""tools/deploy-worker.py's settings read-back AFTER the upload, RUN against a fake Cloudflare. GATELIB_NO_CHROME.

    python3 tools/deploy-worker-readback.test.py

Why (5 Dec 2026, builds/test-deploy-a6-5dec.md): a staging api deploy uploaded fine (/health showed the new
build) and then printed "STOP: bindings LOST in the upload" naming ALL 28 bindings and "EXIT 1 (nothing was
uploaded)". The settings read after the upload had failed; a failed read was taken as an empty list, and die()
always said nothing was uploaded.

urllib.request.urlopen is replaced by a fake that answers the three routes the tool uses (settings GET, script
PUT, /health on workers.dev) and raises on anything else, so nothing leaves this Mac. time.sleep is recorded,
not slept. main() runs in-process on a made-up staging Worker with a made-up, correctly stamped Worker file in a
temp folder and a made-up env file (mode 600).

What it runs:
  1. confirmed   the read-back shows every kept binding: EXIT 0, one read, no wait
  2. retried     a read that fails and then succeeds: EXIT 0 after 2 reads, 2 s apart
  3. failed      HTTP 500, HTTP 401, a body that is not JSON, a timeout, no result, no bindings list, a binding
                 with no name: 3 reads, 2 s apart, then "WARNING: upload done ... read-back FAILED ... cannot
                 confirm bindings", EXIT 5, never "bindings LOST" and never "nothing was uploaded"
  4. lost        a good read missing a binding: 3 reads, "STOP: bindings LOST", names it, says the upload DID
                 happen and how to roll back, EXIT 4; a later good read that confirms them all is EXIT 0; a
                 failed read never hides a good read that showed a loss
  4b. zero       (7 Dec 2026, main 1171) a GOOD read (HTTP 200, readable) that lists NO bindings where some were
                 kept: the read worked, so they really are gone: EXIT 4 with "STOP: bindings LOST" as the first
                 STOP line, never the exit-5 WARNING; a later good read that confirms them is still EXIT 0; a
                 Worker that had no bindings and still has none is EXIT 0
  5. wording     "nothing was uploaded" only before the upload (a refused PUT, a bad stamp: no PUT, EXIT 1); a
                 die() after the upload says UPLOADED and exits 5
  6. unchanged   exactly one PUT in every case (a retry never re-uploads) and the PUT is byte for byte the
                 same whatever the read-back does
  7. callers     exit_meaning(): 4 and 5 say UPLOADED, 1 says nothing uploaded, an unknown code is read as the
                 worst case; release.py and release-lanes.py still stop on any non-zero code and print it
"""
import contextlib, importlib.util, io, json, os, re, shutil, socket, stat, sys, tempfile, urllib.error, urllib.request
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, 'tools')
PASS, FAIL = [0], [0]
PUTS = []                     # PUTs per run, every run


def ok(label, good, detail=''):
    (PASS if good else FAIL)[0] += 1
    print('  %s  %s%s' % ('PASS' if good else 'FAIL', label, ('  (%s)' % (detail,)) if detail else ''))


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    saved = sys.argv
    sys.argv = [path]
    try:
        spec.loader.exec_module(mod)
    finally:
        sys.argv = saved
    return mod


dw = load('deploy_worker_readback_under_test', os.path.join(TOOLS, 'deploy-worker.py'))

TMP = tempfile.mkdtemp(prefix='deploy-worker-readback-')
TOKEN = 'cfut_' + 'B' * 40
ACCT = 'cd' * 16
# The Worker file's name is put together at run time: a suite whose source names a Worker file is run by
# deploy-worker's fast gate for that Worker, and this one tests the tool, not the Worker.
FNAME = 'venueplay-' + 'sms-hook.js'
WORKER = 'venueplay-sms-readbacktest'          # not LIVE, starts with the slot name
KEPT = [('plain_text', 'VP_ENV'), ('secret_text', 'SUPABASE_SERVICE_KEY'), ('kv_namespace', 'RL')]


def write_env():
    p = Path(TMP) / 'env'
    p.write_text('# fake env file\nCF_API_TOKEN=%s\nCF_ACCOUNT_ID=%s\n' % (TOKEN, ACCT))
    os.chmod(p, stat.S_IRUSR | stat.S_IWUSR)
    return p


def write_worker(stamp_ok=True):
    src = "const BUILD = '5 Dec 2026, 10:00 · 00000000';   // made up for the test\nexport default { fetch() { return new Response('ok'); } };\n"
    fp = dw.fingerprint(src)
    src = src.replace('00000000', fp if stamp_ok else 'deadbeef')
    p = Path(TMP) / FNAME
    p.write_text(src)
    return p, fp


class Fake(object):
    """api.cloudflare.com (settings GET, script PUT) and <name>.dean-tindale.workers.dev/health. `after` is the
    list of answers to give the settings reads AFTER the PUT, one per read (the last one repeats)."""

    def __init__(self, after, refuse_put=False, health_stamp=None, before=None):
        self.after, self.refuse_put, self.health_stamp = list(after), refuse_put, health_stamp
        self.before = KEPT if before is None else before
        self.calls, self.put_bodies, self.puts = [], [], 0

    def __call__(self, req, timeout=None):
        url, method = req.full_url, req.get_method()
        self.calls.append((method, url))
        if url.startswith('https://%s.dean-tindale.workers.dev/health' % WORKER):
            return self._resp(200, {'ok': True, 'build': '5 Dec 2026, 10:00 · ' + (self.health_stamp or 'ffffffff')})
        m = re.match(r'https://api\.cloudflare\.com/client/v4/accounts/%s/workers/scripts/%s(/settings)?$' % (ACCT, WORKER), url)
        if not m:
            raise AssertionError('the tool asked for something the fake does not serve: %s %s' % (method, url))
        if method == 'PUT' and not m.group(1):
            self.puts += 1
            self.put_bodies.append(re.sub(rb'vp\d+', b'vpB', req.data))
            if self.refuse_put:
                raise urllib.error.HTTPError(url, 400, 'Bad Request', {}, io.BytesIO(json.dumps({'success': False, 'errors': [{'message': 'refused by the fake'}]}).encode()))
            return self._resp(200, {'success': True, 'result': {'id': WORKER}})
        if method == 'GET' and m.group(1):
            if not self.puts:
                return self._settings(self.before)
            mode = self.after.pop(0) if len(self.after) > 1 else self.after[0]
            if mode == 'ok':
                return self._settings(KEPT)
            if mode == 'drop':
                return self._settings([b for b in KEPT if b[1] != 'VP_ENV'])
            if mode == 'empty':
                return self._settings([])
            if mode == 'noresult':
                return self._resp(200, {'success': True, 'result': None})
            if mode == 'nolist':
                return self._resp(200, {'success': True, 'result': {'compatibility_date': '2026-01-01'}})
            if mode == 'badbinding':
                return self._resp(200, {'success': True, 'result': {'bindings': [{'type': 'plain_text'}], 'compatibility_date': '2026-01-01'}})
            if mode == 'notjson':
                return self._raw(200, b'<html>upstream hiccup</html>')
            if mode == 'timeout':
                raise socket.timeout('timed out')
            if mode in ('500', '401'):
                raise urllib.error.HTTPError(url, int(mode), 'x', {}, io.BytesIO(json.dumps({'success': False, 'errors': [{'message': 'fake ' + mode}]}).encode()))
            raise AssertionError('unknown mode ' + mode)
        raise AssertionError('unexpected %s %s' % (method, url))

    def _settings(self, bindings):
        return self._resp(200, {'success': True, 'result': {'bindings': [{'type': t, 'name': n} for t, n in bindings],
                                                              'compatibility_date': '2026-01-01'}})

    @staticmethod
    def _raw(status, data):
        class R(object):
            pass
        r = R()
        r.status = status
        r.read = lambda: data
        return r

    def _resp(self, status, payload):
        return self._raw(status, json.dumps(payload).encode())


def run(fake, argv=None, health_wait=None):
    """main() in-process with the fake API, the fake env file and a recorded sleep. (exit, output, sleeps)."""
    out, sleeps = io.StringIO(), []
    saved_open, saved_sleep, saved_argv = urllib.request.urlopen, dw.time.sleep, sys.argv
    saved_defaults = dw.wait_for_build.__defaults__
    urllib.request.urlopen = fake
    dw.time.sleep = lambda s: sleeps.append(s)
    if health_wait is not None:
        dw.wait_for_build.__defaults__ = (health_wait,)
    dw.ENV_FILE = ENV
    dw.UPLOADED[0] = False
    sys.argv = ['deploy-worker.py'] + (argv or [WORKER, str(WFILE)])
    code = None
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            try:
                dw.main()
            except SystemExit as e:
                code = e.code
    finally:
        urllib.request.urlopen, dw.time.sleep, sys.argv = saved_open, saved_sleep, saved_argv
        dw.wait_for_build.__defaults__ = saved_defaults
    PUTS.append(fake.puts)
    return code, out.getvalue(), sleeps


def reads_after(fake):
    gets = [i for i, c in enumerate(fake.calls) if c[0] == 'GET' and c[1].endswith('/settings')]
    put = [i for i, c in enumerate(fake.calls) if c[0] == 'PUT']
    return len([i for i in gets if put and i > put[0]])


def last(out):
    lines = out.strip().splitlines()
    return lines[-1] if lines else ''


try:
    ENV = write_env()
    WFILE, STAMP = write_worker()

    print('\n1. the read-back confirms every kept binding')
    f = Fake(['ok'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('confirmed: EXIT 0, DEPLOYED, "all 3 kept binding(s) confirmed"', code == 0 and 'DEPLOYED and proved' in out and 'all 3 kept binding(s) confirmed' in out and last(out) == 'EXIT 0', last(out))
    ok('confirmed: one read after the upload, no wait', reads_after(f) == 1 and sleeps == [], (reads_after(f), sleeps))
    ok('confirmed: never "nothing was uploaded", never LOST, never WARNING', 'nothing was uploaded' not in out and 'LOST' not in out and 'WARNING' not in out)
    ok('confirmed: the tool knows the upload happened once Cloudflare accepted the PUT', dw.UPLOADED[0] is True)
    PUT_OK = f.put_bodies[0]

    print('\n2. a read that fails once is retried')
    f = Fake(['500', 'ok'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('500 then ok: EXIT 0 after 2 reads, one 2 s wait', code == 0 and reads_after(f) == 2 and sleeps == [2] and 'read-back 1/3 failed: HTTP 500' in out, (code, reads_after(f), sleeps))
    f = Fake(['timeout', 'notjson', 'ok'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('timeout, not JSON, then ok: EXIT 0 after 3 reads', code == 0 and reads_after(f) == 3 and sleeps == [2, 2], (code, reads_after(f), sleeps))

    print('\n3. a read-back that fails every try: uploaded, bindings NOT confirmed, EXIT 5')
    for mode in ('500', '401', 'notjson', 'timeout', 'noresult', 'nolist', 'badbinding'):
        f = Fake([mode], health_stamp=STAMP)
        code, out, sleeps = run(f)
        ok('%s x3: EXIT 5, the last line says UPLOADED' % mode,
           code == 5 and last(out) == 'EXIT 5 (UPLOADED, bindings not confirmed)', (code, last(out)))
        ok('%s x3: "WARNING: upload done", read-back FAILED, cannot confirm, check the dashboard' % mode,
           'WARNING: upload done' in out and 'binding read-back FAILED' in out and 'cannot confirm bindings' in out and 'check the dashboard' in out)
        ok('%s x3: never "bindings LOST", never "nothing was uploaded"' % mode, 'LOST' not in out and 'nothing was uploaded' not in out)
        ok('%s x3: 3 reads, 2 s apart (bounded), one PUT, the same PUT' % mode,
           reads_after(f) == 3 and sleeps == [2, 2] and f.puts == 1 and f.put_bodies[0] == PUT_OK, (reads_after(f), sleeps, f.puts))
    f = Fake(['500'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('500 x3: /health shows the new build and the WARNING says so', code == 5 and 'the Worker now runs the new build, /health shows ' + STAMP in out)
    ok('500 x3: the WARNING says if any are missing, roll back in Deployments (an old-file redeploy cannot bring them back)',
       'if any are missing, roll back' in out and 'Deployments > the previous version' in out and 'cannot bring them back' in out)
    f = Fake(['500'], health_stamp=None)
    code, out, sleeps = run(f, health_wait=0.05)
    ok('500 x3 and /health not on the new build: still EXIT 5, and says /health has NOT yet shown it', code == 5 and '/health has NOT yet shown the new build' in out, last(out))

    print('\n4. a good read that is missing a binding: really LOST, EXIT 4')
    f = Fake(['drop'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('drop x3: "STOP: bindings LOST" naming VP_ENV only', code == 4 and 'STOP: bindings LOST' in out and 'VP_ENV' in out.split('LOST')[1].splitlines()[0] and 'SUPABASE_SERVICE_KEY' not in out.split('LOST')[1].splitlines()[0])
    ok('drop x3: says THE UPLOAD DID HAPPEN and how to roll back', 'THE UPLOAD DID HAPPEN' in out and 'Roll back now' in out and 'Deployments' in out)
    ok('drop x3: last line EXIT 4 (UPLOADED, bindings LOST); never "nothing was uploaded"', last(out) == 'EXIT 4 (UPLOADED, bindings LOST)' and 'nothing was uploaded' not in out, last(out))
    put_at = [c[0] for c in f.calls].index('PUT')
    ok('drop x3: 3 reads, then stops before /health; one PUT', reads_after(f) == 3 and f.puts == 1 and not any('workers.dev' in c[1] for c in f.calls[put_at:]))
    f = Fake(['drop', 'ok'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('drop then ok (Cloudflare catching up): EXIT 0', code == 0 and 'LOST' not in out, last(out))
    f = Fake(['drop', '500', '500'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('drop then two failed reads: a good read showed a loss, so EXIT 4, not 5', code == 4 and 'bindings LOST' in out, last(out))

    print('\n4b. a GOOD read that lists NO bindings where some were kept: really LOST, EXIT 4 (7 Dec, main 1171)')
    f = Fake(['empty'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('empty x3: EXIT 4, the last line EXIT 4 (UPLOADED, bindings LOST)', code == 4 and last(out) == 'EXIT 4 (UPLOADED, bindings LOST)', (code, last(out)))
    stops = [l for l in out.splitlines() if l.startswith(('STOP', 'WARNING'))]
    ok('empty x3: the FIRST stop line is "STOP: bindings LOST in the upload" naming all 3 kept bindings',
       bool(stops) and stops[0].startswith('STOP: bindings LOST in the upload:') and all(n in stops[0] for _, n in KEPT), stops)
    lines = out.splitlines()
    at = [i for i, l in enumerate(lines) if l.startswith('STOP: bindings LOST')]
    ok('empty x3: right after it, "the read-back answered fine ... listed NO bindings at all: all 3 kept binding(s) are gone"',
       bool(at) and at[0] + 1 < len(lines) and 'answered fine (HTTP 200, readable)' in lines[at[0] + 1]
       and 'listed NO bindings at all' in lines[at[0] + 1] and 'all 3 kept binding(s) are gone' in lines[at[0] + 1], lines[at[0] + 1] if at and at[0] + 1 < len(lines) else at)
    ok('empty x3: says THE UPLOAD DID HAPPEN and Roll back now (Deployments), after the STOP line',
       'THE UPLOAD DID HAPPEN' in out and 'Roll back now' in out and 'Deployments' in out and bool(at)
       and out.index('THE UPLOAD DID HAPPEN') > out.index('STOP: bindings LOST'))
    ok('empty x3: never the exit-5 WARNING, never "cannot confirm", never "nothing was uploaded", never EXIT 5',
       'WARNING' not in out and 'cannot confirm' not in out and 'nothing was uploaded' not in out and 'EXIT 5' not in out)
    put_at = [c[0] for c in f.calls].index('PUT')
    ok('empty x3: still retried (3 reads, 2 s apart), then stops before /health; one PUT, the same PUT',
       reads_after(f) == 3 and sleeps == [2, 2] and f.puts == 1 and f.put_bodies[0] == PUT_OK
       and not any('workers.dev' in c[1] for c in f.calls[put_at:]), (reads_after(f), sleeps, f.puts))
    ok('empty x3: each read says "3 missing (it listed NO bindings at all)"',
       out.count('3 missing (it listed NO bindings at all)') == 3, out.count('3 missing (it listed NO bindings at all)'))
    f = Fake(['empty', 'ok'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('empty then ok (Cloudflare catching up): EXIT 0, never LOST', code == 0 and 'LOST' not in out and last(out) == 'EXIT 0', last(out))
    f = Fake(['empty', '500', 'timeout'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('empty then two failed reads: a good read showed the loss, so EXIT 4, not 5', code == 4 and 'bindings LOST' in out and 'WARNING' not in out, last(out))
    f = Fake(['500', '500', 'empty'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('two failed reads then a good empty one: EXIT 4', code == 4 and 'listed NO bindings at all' in out, last(out))
    f = Fake(['drop', 'empty', 'drop'], health_stamp=STAMP)
    code, out, sleeps = run(f)
    ok('drop, empty, drop: EXIT 4 naming VP_ENV only (the last good read), no "NO bindings" STOP note',
       code == 4 and 'are gone' not in out and 'SUPABASE_SERVICE_KEY' not in out.split('STOP: bindings LOST')[1].splitlines()[0], last(out))
    f = Fake(['empty'], health_stamp=STAMP, before=[])
    code, out, sleeps = run(f)
    ok('a Worker that had NO bindings and still has none: EXIT 0, "all 0 kept binding(s) confirmed", one read',
       code == 0 and 'all 0 kept binding(s) confirmed' in out and 'LOST' not in out and reads_after(f) == 1, last(out))
    saved_open, saved_sleep = urllib.request.urlopen, dw.time.sleep
    urllib.request.urlopen, dw.time.sleep = Fake(['empty']), (lambda s: None)
    urllib.request.urlopen.puts = 1
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            rb = dw.read_back(TOKEN, ACCT, WORKER, KEPT)
    finally:
        urllib.request.urlopen, dw.time.sleep = saved_open, saved_sleep
    ok("read_back() on a good empty answer: ('lost', every kept binding, 'it listed NO bindings at all')",
       rb == ('lost', sorted(KEPT), 'it listed NO bindings at all'), rb)

    print('\n5. "nothing was uploaded" only when it is true')
    f = Fake(['ok'], refuse_put=True)
    code, out, sleeps = run(f)
    ok('Cloudflare refuses the PUT: EXIT 1 (nothing was uploaded), no read-back', code == 1 and last(out) == 'EXIT 1 (nothing was uploaded)' and reads_after(f) == 0, last(out))
    ok('a refused PUT is not marked as uploaded', dw.UPLOADED[0] is False)
    bad = Path(TMP) / 'bad'
    bad.mkdir()
    BAD = bad / FNAME
    BAD.write_text(WFILE.read_text().replace(STAMP, 'deadbeef'))
    f = Fake(['ok'])
    code, out, sleeps = run(f, [WORKER, str(BAD)])
    ok('a bad stamp: EXIT 1 (nothing was uploaded), no PUT', code == 1 and last(out) == 'EXIT 1 (nothing was uploaded)' and f.puts == 0, last(out))
    out = io.StringIO()
    dw.UPLOADED[0] = True
    try:
        with contextlib.redirect_stdout(out):
            dw.die('something after the upload')
        code = None
    except SystemExit as e:
        code = e.code
    finally:
        dw.UPLOADED[0] = False
    ok('a die() after the upload: EXIT 5 and says UPLOADED, never "nothing was uploaded"',
       code == 5 and 'UPLOADED' in out.getvalue() and 'nothing was uploaded' not in out.getvalue(), out.getvalue().strip())

    print('\n6. what is uploaded does not change')
    ok('the PUT carries keep_bindings for every kept type and the file as it is on disk',
       b'"keep_bindings"' in PUT_OK and b'kv_namespace' in PUT_OK and WFILE.read_bytes() in PUT_OK)
    ok('the tool never re-uploads on a retry (at most one PUT in every run above)', len(PUTS) > 10 and max(PUTS) == 1, PUTS)
    # Round 2 (review NIT 3): the PUT against a FIXED expected shape, not only the same across outcomes, so a change to
    # what is uploaded (a compatibility flag, a binding, a migration) turns this red.
    parts = [x for x in PUT_OK.split(b'--vpB') if x.strip() not in (b'', b'--', b'--\r\n')]
    heads = [x.split(b'\r\n\r\n', 1)[0].strip() for x in parts]
    ok('the PUT is exactly two parts: metadata.json (application/json) then worker.js (javascript+module)',
       heads == [b'Content-Disposition: form-data; name="metadata"; filename="metadata.json"\r\nContent-Type: application/json',
                 b'Content-Disposition: form-data; name="worker.js"; filename="worker.js"\r\nContent-Type: application/javascript+module'], heads)
    meta_raw = parts[0].split(b'\r\n\r\n', 1)[1][:-2] if parts else b''
    try:
        meta = json.loads(meta_raw)
    except Exception:
        meta = None
    WANT_META = {'main_module': 'worker.js', 'compatibility_date': '2026-01-01', 'compatibility_flags': [],
                 'keep_bindings': ['kv_namespace', 'plain_text', 'secret_text']}
    ok('the metadata is exactly main_module, compatibility_date (kept from the Worker), compatibility_flags [] and '
       'keep_bindings [kv_namespace, plain_text, secret_text]; no bindings, no migrations', meta == WANT_META, meta)
    ok('the metadata is byte for byte json.dumps of that (%d bytes)' % len(json.dumps(WANT_META)), meta_raw == json.dumps(WANT_META).encode(), meta_raw)
    ok('the worker part is the file on disk, whole, and nothing after it but the closing boundary',
       len(parts) == 2 and parts[1].split(b'\r\n\r\n', 1)[1] == WFILE.read_bytes() + b'\r\n')

    print('\n7. callers read the exit code fail closed')
    ok('exit_meaning: 4 and 5 say UPLOADED, 1 says nothing was uploaded',
       'UPLOADED' in dw.exit_meaning(4) and 'UPLOADED' in dw.exit_meaning(5) and 'nothing was uploaded' in dw.exit_meaning(1) and 'UPLOADED' in dw.exit_meaning(2))
    ok('exit_meaning: 4 covers a read that listed none at all; 5 is a read-back that could not be done',
       'none listed at all' in dw.exit_meaning(4) and 'LOST' in dw.exit_meaning(4) and 'could not be done' in dw.exit_meaning(5)
       and 'LOST' not in dw.exit_meaning(5), (dw.exit_meaning(4), dw.exit_meaning(5)))
    ok('exit_meaning: a code the tool does not use is read as UPLOADED and not confirmed', 'UPLOADED and not confirmed' in dw.exit_meaning(9) and 'UPLOADED' in dw.exit_meaning(None))
    rsrc = io.open(os.path.join(TOOLS, 'release.py'), encoding='utf-8').read()
    ok('release.py step 2 stops on ANY non-zero deploy-worker code and prints its meaning',
       re.search(r"if r\.returncode != 0:\n\s+stop\('%s did not deploy cleanly \(exit %s: %s\)", rsrc) is not None and 'dw_exit_meaning(r.returncode)' in rsrc)
    lsrc = io.open(os.path.join(TOOLS, 'release-lanes.py'), encoding='utf-8').read()
    ok('release-lanes.py U6 and R5 stop on ANY non-zero deploy-worker code and print its meaning',
       lsrc.count('if rc != 0:\n                raise Stop(') >= 2 and 'dw_exit_meaning(rc, wt)' in lsrc and 'dw_exit_meaning(rc, root)' in lsrc)
    rel = load('release_for_readback', os.path.join(TOOLS, 'release.py'))
    ok('release.py reads 5 as UPLOADED through deploy-worker\'s own table', 'UPLOADED' in rel.dw_exit_meaning(5) and 'UPLOADED' in rel.dw_exit_meaning(42))
    ok('release.py step 2 prints the next step for the code (the lanes\' one function): 4 = the dashboard Deployments FIRST',
       'dw_stop_advice(r.returncode, LIVE_WORKERS[w])' in rsrc and 'Deployments > the previous version' in rel.dw_stop_advice(4, 'venueplay-api')
       and 'FIRST' in rel.dw_stop_advice(4, 'venueplay-api') and 'dashboard FIRST' in rel.dw_stop_advice(5, 'venueplay-api')
       and rel.dw_stop_advice(1, 'venueplay-api') == 'Roll back: python3 tools/release.py --rollback --go')

    print('\n8. this suite stays out of the Worker fast gate')
    ok('deploy-worker\'s fast gate does not pick this suite for the SMS Worker',
       'tools/deploy-worker-readback.test.py' not in dw.suites_naming(FNAME, 'venueplay-sms'))
finally:
    shutil.rmtree(TMP, ignore_errors=True)

print('')
print('%d of %d checks passed' % (PASS[0], PASS[0] + FAIL[0]))
sys.exit(1 if FAIL[0] else 0)
