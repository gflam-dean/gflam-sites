#!/usr/bin/env python3
"""DID IT ACTUALLY WORK, ON A REAL SCREEN?

release-check.py has said, in its own closing paragraph, that it cannot open a browser,
and that after a release which touches a game or a screen somebody has to go and look.
On 16 September 2026 that sentence cost a live venue a day.

Three faults shipped that morning and every one of them read correctly in the file:

  - a CONNECTING badge painted across the sales page, because a markup hidden attribute
    lost to a display:flex twenty lines above it
  - the venue name missing from four game walls, because the code sat inside a function
    that returns early when there is no slug, and a demo has no slug on purpose
  - tvStatus declared inside an if, so it was only bound when that if ran, and Tugun
    Bowls Club's television spent the day throwing "tvStatus is not a function" out of
    its connection handler: no status, no transport recorded, and no way to mark itself
    deaf when the channel closed

All 292 checks in the gate were green through all three. The only thing that could see
them was venueplay/screen-check.html, which renders the real screen and asserts what is
PAINTED, and that is a page a person has to remember to open.

This runs that page from the command line, in a real headless Chrome, in REAL TIME, and
turns it into an exit code. Nobody has to remember anything.

  python3 tools/verify-live.py                    the venues that have real screens
  python3 tools/verify-live.py --all              every active venue
  python3 tools/verify-live.py --venue wellshot-hotel
  python3 tools/verify-live.py --stamp            record a pass for this commit
  python3 tools/verify-live.py --all --two        same as --all: two at a time is the DEFAULT (--two is accepted, changes nothing)
  python3 tools/verify-live.py --all --one        every active venue, ONE screen at a time (the old single-pass run)
  python3 tools/verify-live.py --phone-logo       ONLY the player-phone venue logo check (read-only HTTP, no Chrome)
  python3 tools/verify-live.py --prove            prove that check on stubbed answers (no network at all)

Every default run (and so release.py step 4), and every --venue and --all run, also asks live whether a player
phone at a venue with an uploaded logo is SENT that logo (tools/phonelogo.py, INBOX 1024); only --only partyplay
skips it. It ships in the same release as the Worker fix that sends logo_url (INBOX 1023), never before it: on a
Worker without that fix it is red, and a red here stops release.py at step 4, after the push.

TWO AT A TIME IS THE DEFAULT (Jobs row 304, 7 Dec 2026; made the default 25 Dec 2026, R15). Every run checks two screens
at once unless it is told --one (or VP_VERIFY_LIVE_LANES=1 in the environment). --two and VP_VERIFY_LIVE_LANES=2 still
work and say the same as the default. --one with --two refuses. release.py needs no flag. Two at once each in its OWN Chrome (own profile,
own debug port, own socket: nothing is shared between the two). The verdict is the same as one at a time by
construction: every screen is checked by the same check_one with the same patience, results are kept in a slot per job
and printed in job order, a lane that crashes or a job no lane reached is a red, and a result whose slug is not its
job's is a red. Never more than two: any other number refuses. The side-by-side trial on live (25 Dec 2026: --all 35/35
one at a time in 2314 s, 35/35 two at a time in 1205 s; the default set 162 s vs 106 s, all green both ways) is why two is
the default. Proven on fake browsers in tools/screen-check-lanes.test.py.

WHY NOT --dump-dom AND --virtual-time-budget, which is three lines instead of two hundred:
because Chrome's virtual clock races ahead while a WebSocket sits open and idle, so the
forty second watch elapses before Supabase has had any real time to answer. Tried first,
and it reported Tugun as FAILED on the two checks that had just been fixed and proven by
hand. A check that cries wolf on the one thing it exists to watch is worse than no check,
so this drives Chrome over the debug protocol and waits in real seconds.
"""

import argparse
import atexit
import base64
import io
import json
import os
import re
import shutil
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nolive   # a test browser never reaches production (16 Nov 2026): see tools/nolive.py

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
SITE = 'https://venueplay.com.au'
PARTY = 'https://partyplay.com.au'
STAMP = os.path.join(ROOT, '.verify-live.json')

# THE SCREENS THAT ARE REAL. Every other active venue in the database is a test account
# somebody made on a laptop; running all seventeen takes half an hour and tells you
# nothing new, because tv.html is the same file for all of them. --all is there for when
# a change could plausibly land differently per venue (advertising, logos, a slug fix).
REAL_SCREENS = ['tugun-bowls', 'wellshot-hotel']

# PartyPlay has ONE check and no venues, because it has no venues: a party is a licence
# somebody paid for. Its check drives /practice, which is the same 90 ball engine with
# three made-up guests and no licence, plus the telly, the join page and the page that
# takes the money. The ten games themselves still need a real party and a real room.
PARTYPLAY_CHECK = PARTY + '/screen-check'

# Any change under these paths is a change a person would have had to go and look at.
WATCHED = (
    'venueplay/tv.html',
    'venueplay/app/trivia/screen.html',
    'venueplay/app/musical/screen.html',
    'venueplay/app/raffle/screen.html',
    'venueplay/app/members/screen.html',
    'venueplay/app/vp-',
    'venueplay/screen-check.html',
    'partyplay/tv.html',
    'partyplay/play.html',
    'partyplay/host.html',
    'partyplay/practice.html',
    'partyplay/index.html',
    'partyplay/screen-check.html',
)

GREEN, RED, DIM, YELL, OFF = '\033[32m', '\033[31m', '\033[2m', '\033[33m', '\033[0m'


class WS(object):
    """The smallest WebSocket client that can carry the debug protocol.

    Python 3.9 on this machine has no websocket library and there is no pip install in
    the deploy path, so the handshake and the frames are done here. It only ever speaks
    to Chrome on 127.0.0.1, so there is no TLS and no fragmentation handling.
    """

    def __init__(self, url, timeout=60):
        rest = url.split('://', 1)[1]
        hostport, _, path = rest.partition('/')
        host, port = hostport.split(':')
        self.s = socket.create_connection((host, int(port)), timeout=timeout)
        self.s.settimeout(timeout)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall(('GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\n'
                        'Connection: Upgrade\r\nSec-WebSocket-Key: %s\r\n'
                        'Sec-WebSocket-Version: 13\r\n\r\n' % (path, hostport, key)).encode())
        buf = b''
        while b'\r\n\r\n' not in buf:
            chunk = self.s.recv(4096)
            if not chunk:
                raise IOError('Chrome closed the debug socket during the handshake')
            buf += chunk
        self.buf = buf.split(b'\r\n\r\n', 1)[1]

    def _fill(self, n):
        """Make sure n bytes are buffered, WITHOUT taking any of them.

        A caller can put a short timeout on the socket (console-in-chrome.test.py asks a page
        with 8 seconds, so that a hung page is a FAIL and not a wait). When that timeout went
        off halfway through a frame, the old reader had already taken the frame's first bytes
        out of the buffer, and every message after it was read from the wrong place. Nothing
        is taken now until the whole frame is here, so a timeout leaves the stream intact."""
        while len(self.buf) < n:
            d = self.s.recv(65536)
            if not d:
                raise IOError('Chrome closed the debug socket')
            self.buf += d

    def send(self, obj):
        p = json.dumps(obj).encode()
        h = bytearray([0x81])
        n = len(p)
        if n < 126:
            h.append(0x80 | n)
        elif n < 65536:
            h.append(0x80 | 126); h += struct.pack('>H', n)
        else:
            h.append(0x80 | 127); h += struct.pack('>Q', n)
        m = os.urandom(4); h += m
        self.s.sendall(bytes(h) + bytes(b ^ m[i % 4] for i, b in enumerate(p)))

    def recv(self):
        while True:
            self._fill(2)
            b0, b1 = self.buf[0], self.buf[1]
            n, at = b1 & 127, 2
            if n == 126:
                self._fill(4); n = struct.unpack('>H', self.buf[2:4])[0]; at = 4
            elif n == 127:
                self._fill(10); n = struct.unpack('>Q', self.buf[2:10])[0]; at = 10
            if b1 & 0x80:
                at += 4
            self._fill(at + n)
            payload, self.buf = self.buf[at:at + n], self.buf[at + n:]
            op = b0 & 0x0F
            if op == 1:
                m = json.loads(payload.decode('utf-8', 'replace'))
                if 'method' in m and m['method'].startswith('Network.'):
                    nolive.note_event(m)
                return m
            if op == 8:
                raise IOError('Chrome closed the debug socket')

    def close(self):
        try:
            self.s.close()
        except Exception:
            pass


# EVERY CHROME THIS PROCESS STARTED, so that whatever ends the process ends them too.
#
# 24 to 26 Oct 2026: 50 to 70 headless Chromes piled up on Dean's Mac, pushed the load past 10,
# made the next suites time out, and kept process groups alive so "wait until the group is gone"
# watchers never fired. Every suite closed its Browser in a finally, and that is not enough:
# a SIGTERM (a timeout from the gate, a kill from a person) ends Python at once without running
# any finally, and a suite that threw before it reached its finally left Chrome up as well. So
# the Browser registers itself here, atexit closes whatever is still open, and SIGTERM/SIGINT
# close them and then exit the way the signal would have.
_LIVE = []
_HANDLERS_ON = False


def close_all_browsers():
    for b in list(_LIVE):
        try:
            b.close()
        except Exception:
            pass


nolive.on_exit_close(close_all_browsers)


def _on_signal(signum, frame):
    close_all_browsers()
    # Raise, so a finally on the way out still runs; the default action would have been to die here.
    raise SystemExit(128 + signum)


def _install_handlers():
    global _HANDLERS_ON
    if _HANDLERS_ON:
        return
    _HANDLERS_ON = True
    atexit.register(close_all_browsers)
    import threading
    if threading.current_thread() is not threading.main_thread():
        return                      # signal handlers can only be set from the main thread; atexit still covers us
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        try:
            prev = signal.getsignal(sig)
            if prev in (signal.SIG_DFL, None):
                signal.signal(sig, _on_signal)
        except Exception:
            pass


def kill_tree(pid, grace=10):
    """SIGTERM the process, wait up to `grace` seconds, then SIGKILL it and every descendant
    still standing. Chrome normally takes its renderers down with it on SIGTERM; when it does
    not (a Chrome already wedged, or killed with -9), the renderers are what piles up."""
    def descendants(root):
        try:
            out = subprocess.run(['ps', '-axo', 'pid=,ppid='], capture_output=True, text=True).stdout
        except Exception:
            return []
        kids = {}
        for line in out.splitlines():
            parts = line.split()
            if len(parts) == 2:
                kids.setdefault(int(parts[1]), []).append(int(parts[0]))
        found, todo = [], [root]
        while todo:
            p = todo.pop()
            for k in kids.get(p, []):
                found.append(k)
                todo.append(k)
        return found
    try:
        os.kill(pid, signal.SIGTERM)
    except Exception:
        pass
    end = time.time() + grace
    while time.time() < end:
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            break
        except Exception:
            break
        time.sleep(0.2)
    for p in [pid] + descendants(pid):
        try:
            os.kill(p, signal.SIGKILL)
        except Exception:
            pass


class Browser(object):
    # A TEST browser by default: every production host goes to tools/nolive.py's trap and an attempt fails the
    # suite. Only the deliberately live tools say live=True (this file's own run, live-join-own-domain.py,
    # measure-reconnect-in-chrome.py). Never set it to get a suite green: point the suite at its own rig instead.
    LIVE = False

    def __init__(self, extra_args=(), live=None):
        """`extra_args`: more Chrome switches for one suite (11 Nov 2026), e.g. a TV whose browser blocks sound until
        it is clicked ('--autoplay-policy=document-user-activation-required'). Default none: every caller unchanged.
        `live`: True only for a tool whose job is to look at production (see LIVE above)."""
        self.live = self.LIVE if live is None else bool(live)
        if not self.live:
            nolive.refuse_bypass(extra_args)
            guard = nolive.chrome_args()
        else:
            guard = []
        if not os.path.exists(CHROME):
            raise SystemExit('Google Chrome is not at %s. This tool needs a real browser;\n'
                             'there is no way to check what a screen PAINTS without one.' % CHROME)
        _install_handlers()
        self.profile = tempfile.mkdtemp(prefix='verify-live-')
        self.port = self._free_port()
        self.proc = subprocess.Popen(
            [CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run',
             '--no-default-browser-check', '--window-size=1280,800',
             '--user-data-dir=' + self.profile,
             '--remote-debugging-port=%d' % self.port] + guard + list(extra_args or ()) + ['about:blank'],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        _LIVE.append(self)
        # Two minutes, not forty seconds, and stop early if Chrome has died. On 20 Oct 2026, with the
        # machine at a load average of 700 to 900 (other agents' suites), a plain Chrome took 25
        # seconds to open its port and sometimes more than 40, and every suite then said "Nothing
        # was checked". A Chrome that is starting is not a Chrome that failed.
        ver = None
        end = time.time() + 120
        while time.time() < end and self.proc.poll() is None:
            try:
                ver = json.loads(urllib.request.urlopen(
                    'http://127.0.0.1:%d/json/version' % self.port, timeout=2).read())
                break
            except Exception:
                time.sleep(0.5)
        if not ver:
            self.close()
            raise SystemExit('Chrome would not open its debug port. Nothing was checked.')
        self.ws = WS(ver['webSocketDebuggerUrl'])
        self.n = 0

    @staticmethod
    def _free_port():
        # A FIXED PORT IS A RACE. release-check and this tool can both be running, and
        # prove-checks.py runs the gate over and over. Two Chromes on 9222 means the
        # second one silently attaches to the first one's tabs.
        s = socket.socket()
        s.bind(('127.0.0.1', 0))
        p = s.getsockname()[1]
        s.close()
        return p

    def call(self, method, params=None, session=None):
        self.n += 1
        msg = {'id': self.n, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        self.ws.send(msg)
        while True:
            m = self.ws.recv()
            if m.get('id') == self.n:
                if 'error' in m:
                    raise IOError('%s: %s' % (method, m['error']))
                res = m.get('result', {})
                if method == 'Target.attachToTarget' and not self.live and res.get('sessionId'):
                    # so tools/nolive.py knows the full address of anything this tab sends to production
                    try:
                        self.call('Network.enable', {'maxPostDataSize': 0}, session=res['sessionId'])
                    except Exception:
                        pass
                return res

    def open_tab(self, url):
        """Every page gets a WINDOW of its own, so every page is on screen.

        A second tab in the same window put the first one behind it: document.visibilityState
        "hidden", timers held to once a second, and its renderer given background priority by
        macOS. On a busy machine that starved tab went 10 seconds and more without running
        (console-in-chrome.test.py, 20 Oct 2026: the phone "did not answer" while the console was
        in front, and blocked three releases). A phone and a bar tablet are two devices, each
        with its own screen on, so two windows is the faithful model and two tabs never was."""
        tid = self.call('Target.createTarget', {'url': url, 'newWindow': True})['targetId']
        sid = self.call('Target.attachToTarget', {'targetId': tid, 'flatten': True})['sessionId']
        if url != 'about:blank':
            self._wait_for_page(sid)
        return tid, sid

    def _wait_for_page(self, sid, wait=120):
        """Do not hand back a tab until it is showing the page asked for, not Chrome's blank one.

        Target.createTarget answers as soon as the window exists, and the window starts on an
        empty about:blank document whose readyState is already "complete". The real page replaces
        it only when the server's first bytes arrive. Ask anything before then and the BLANK
        document answers: touring-signups.test.py asked "complete?", heard yes from about:blank,
        filled in a form that was not there, and then waited 30 s for an error message that could
        never come ("and it says the signup did not go through", 20 and 21 Oct 2026, under load;
        a reply 0.3 s late is enough, measured). Waiting here fixes every caller at once. The wait
        ends when the tab has left about:blank (the page, an error page or a redirect); whether
        that page then loads is still each caller's own question."""
        end = time.time() + wait
        while time.time() < end:
            try:
                href = self.eval(sid, 'location.href')
            except IOError:
                href = None          # the blank document was swapped out mid-question; ask again
            if href and href != 'about:blank':
                return True
            time.sleep(0.1)
        return False

    def eval(self, session, expr):
        r = self.call('Runtime.evaluate',
                      {'expression': expr, 'returnByValue': True, 'awaitPromise': False},
                      session=session)
        return r.get('result', {}).get('value')

    # ---- "is the page hung, or is the machine slow?" ----
    BUSY_S = 5        # this much of the page's OWN main-thread CPU spent while it did not answer: it stopped
    PATIENCE = 60     # how long a page that is NOT busy may take to answer on a starved machine

    def _timed(self, method, params, session, wait):
        self.ws.s.settimeout(wait)
        try:
            return True, self.call(method, params, session=session)
        except (socket.timeout, OSError):
            return False, None
        finally:
            self.ws.s.settimeout(60)

    def page_cpu(self, sid, wait):
        """The page's main-thread CPU seconds (Performance.getMetrics in thread ticks), or None."""
        self._cpu = getattr(self, '_cpu', {})
        if ('on', sid) not in self._cpu:
            if not self._timed('Performance.enable', {'timeDomain': 'threadTicks'}, sid, wait)[0]:
                return None
            self._cpu[('on', sid)] = True
        got, r = self._timed('Performance.getMetrics', {}, sid, wait)
        v = [m['value'] for m in (r or {}).get('metrics', []) if m['name'] == 'TaskDuration'] if got else []
        if v:
            self._cpu[sid] = v[0]
        return v[0] if v else None

    def evaluate(self, sid, expr, wait=8, await_promise=False):
        """Runtime.evaluate's result, or None when the PAGE has stopped (a hung page).

        "No answer in 8 seconds" is not the same as hung on a busy machine (20 Oct 2026). With the
        gate running beside other agents' Chrome suites (load average 400 to 900 on eight cores) an
        answer sometimes took 40 to 96 seconds to come back while the page itself was idle: it, the
        browser and this process were all waiting for a CPU. So a late answer is a question, not a
        verdict, and the page's own CPU clock answers it:
          - no answer at all inside PATIENCE                  hung (a native dialog never answers)
          - an answer, but BUSY_S or more of the page's own main-thread CPU spent since the question
            was put                                           hung (a loop, even one that ends)
          - an answer, and the page was not busy              the machine was slow; the answer stands
        CPU time does not grow while a process waits for a core, and it does grow while a page
        spins, so it is the one measure that separates the two. Proven both ways in prove-checks.py
        for console-in-chrome.test.py: the native dialog, and a twelve-second loop on Open lobby."""
        base = self.page_cpu(sid, wait)
        if base is None:
            base = getattr(self, '_cpu', {}).get(sid)      # the last reading, a little older: errs towards hung
        params = {'expression': expr, 'returnByValue': True, 'awaitPromise': bool(await_promise)}
        if base is not None:
            answered, r = self._timed('Runtime.evaluate', params, sid, wait)
            if answered:
                return r
        answered, r = self._timed('Runtime.evaluate', params, sid, self.PATIENCE)
        if not answered:
            return None
        now = self.page_cpu(sid, self.PATIENCE)
        if base is None or now is None or now - base >= self.BUSY_S:
            return None
        return r

    def close_tab(self, tid):
        try:
            self.call('Target.closeTarget', {'targetId': tid})
        except Exception:
            pass

    def close(self):
        """Idempotent: atexit, a signal handler and the suite's own finally may all call it."""
        if self in _LIVE:
            _LIVE.remove(self)
        try:
            self.ws.close()
        except Exception:
            pass
        try:
            if self.proc.poll() is None:
                kill_tree(self.proc.pid)
            try:
                self.proc.wait(timeout=5)
            except Exception:
                pass
        except Exception:
            pass
        shutil.rmtree(self.profile, ignore_errors=True)


# The page writes its rows as <div class="row ok|bad|info"><div class="tag">..</div>
# <div><div>TEXT</div><div class="why">WHY</div></div></div>. Read them out of the live
# DOM rather than the HTML source, because half of them do not exist until it has run.
READ_ROWS = """
(function () {
  var v = document.getElementById('verdict');
  var rows = [].map.call(document.querySelectorAll('#out .row'), function (r) {
    var t = r.querySelector('.tag'), w = r.querySelector('.why'),
        h = r.querySelector('div > div');
    return { kind: (r.className.split(' ')[1] || ''),
             tag: t ? t.textContent.trim() : '',
             text: h ? h.textContent.trim() : '',
             why: w ? w.textContent.trim() : '' };
  });
  return JSON.stringify({ verdict: v ? v.textContent.trim() : '', rows: rows });
})()
"""


def check_one(br, slug, url, patience):
    tid, sid = br.open_tab(url)
    started = time.time()
    try:
        while True:
            time.sleep(5)
            try:
                raw = br.eval(sid, READ_ROWS)
            except Exception as e:
                return {'slug': slug, 'verdict': '', 'rows': [],
                        'broke': 'could not read the page: %s' % e}
            data = json.loads(raw) if raw else {'verdict': '', 'rows': []}
            verdict = data.get('verdict', '')
            if verdict and 'running' not in verdict.lower():
                data['slug'] = slug
                data['broke'] = ''
                data['seconds'] = int(time.time() - started)
                return data
            if time.time() - started > patience:
                # NEVER REPORT A HALF RUN AS A PASS. An hour after the screen-check was
                # written I read it while it was still going, saw nothing but green, and
                # said the four game walls were fine. Two of them had not been checked
                # yet. An unfinished run is a FAILURE to check, which is its own red.
                data['slug'] = slug
                data['broke'] = ('the check never finished. It reached %d of its rows in %d '
                                 'seconds and the verdict still said "%s"'
                                 % (len(data.get('rows', [])), int(time.time() - started),
                                    verdict or 'nothing'))
                return data
    finally:
        br.close_tab(tid)


def lanes_wanted(two, env, one=False):
    """1 or 2, never more (Jobs row 304: "never more than two"). TWO IS THE DEFAULT (R15, 25 Dec 2026): unset, empty or 2
    in VP_VERIFY_LIVE_LANES, or --two, is two at a time. --one or VP_VERIFY_LIVE_LANES=1 is one at a time (--one beats
    the environment). --one with --two refuses. Anything else refuses, so a typo can never quietly run three or one."""
    if one and two:
        raise SystemExit('--one and --two together: pick one (two at a time is the default, --one is one at a time).')
    raw = (env.get('VP_VERIFY_LIVE_LANES') or '').strip()
    if raw not in ('', '1', '2'):
        raise SystemExit('VP_VERIFY_LIVE_LANES=%r: only 1 or 2 (never more than two screens at a time).' % raw)
    return 1 if (one or (raw == '1' and not two)) else 2


def print_result(r, head=True):
    """One job's lines, exactly as the one-at-a-time loop always printed them (real-night-free.py reads them).
    head=False: the '  slug ... ' part is already on the line (one at a time writes it before the check starts)."""
    if head:
        sys.stdout.write('  %s ... ' % r['slug'])
    reds = [x for x in r['rows'] if x['kind'] == 'bad']
    if r['broke']:
        print('%sCOULD NOT CHECK%s' % (RED, OFF))
        print('      %s%s%s' % (DIM, r['broke'], OFF))
    elif reds:
        print('%s%s%s  %s(%ds)%s' % (RED, r['verdict'], OFF, DIM, r.get('seconds', 0), OFF))
    else:
        print('%s%s%s  %s(%ds)%s' % (GREEN, r['verdict'], OFF, DIM, r.get('seconds', 0), OFF))
    for x in reds:
        print('      %sFAIL%s %s' % (RED, OFF, x['text']))
        if x['why']:
            print('           %s%s%s' % (DIM, x['why'], OFF))
    sys.stdout.flush()


def _own(r, slug, why=None):
    """The result for THIS job, or a red saying why not. A result that is missing, not a dict, or carries another
    job's slug never counts as this job's pass: in two lanes that is the one way a red could be filed under a green."""
    if why:
        return {'slug': slug, 'verdict': '', 'rows': [], 'broke': why}
    if not isinstance(r, dict) or r.get('slug') != slug:
        got = r.get('slug') if isinstance(r, dict) else type(r).__name__
        return {'slug': slug, 'verdict': '', 'rows': [], 'broke': 'the result handed back was not this screen\'s '
                '(it said %r): not counted' % (got,)}
    r.setdefault('rows', [])
    r.setdefault('broke', '')
    r.setdefault('verdict', '')
    return r


def run_jobs(jobs, patience, lanes=1):
    """Check every (slug, url) in jobs; print each in JOB ORDER; return the results in job order.

    lanes=1 is the loop this tool always ran: one Chrome, one screen after another, printed as each finishes, and an
    exception ends the run (exit not 0) as it always did.

    lanes=2 (Jobs row 304): two Chromes, started here on the main thread (signal handlers can only be set there),
    each driven by its own thread and never shared. Each job has its own slot; a lane writes only the slot of the job it
    took, and only through _own(), which refuses a result carrying another slug. A lane that throws marks ITS job red
    and stops; the other lane takes what is left; a job nobody reached is red. The main thread prints slot 0, then slot
    1, ... as each fills, so the output reads exactly as one at a time (only the seconds differ)."""
    if lanes not in (1, 2):
        raise SystemExit('run_jobs: lanes must be 1 or 2, not %r' % (lanes,))
    if lanes == 1 or len(jobs) < 2:
        br = Browser(live=True)   # this tool's whole job is to look at the live screens
        results = []
        try:
            for slug, url in jobs:
                sys.stdout.write('  %s ... ' % slug)
                sys.stdout.flush()
                r = _own(check_one(br, slug, url, patience), slug)
                results.append(r)
                print_result(r, head=False)
        finally:
            br.close()
        return results

    import threading
    slugs = [s for s, _ in jobs]
    if len(set(slugs)) != len(slugs):
        # the same screen in both lanes at once would be two TVs on one venue: not what one at a time checks
        raise SystemExit('two at a time: a screen is listed twice (%s); run it with --one.'
                         % ', '.join(sorted(set(s for s in slugs if slugs.count(s) > 1))))
    browsers = []
    try:
        for _ in range(2):
            browsers.append(Browser(live=True))
        slots = [None] * len(jobs)
        nxt = [0]
        cv = threading.Condition()
        done_lanes = [0]

        def lane(br):
            try:
                while True:
                    with cv:
                        i = nxt[0]
                        if i >= len(jobs):
                            return
                        nxt[0] += 1
                    slug, url = jobs[i]
                    try:
                        r = _own(check_one(br, slug, url, patience), slug)
                    except BaseException as e:   # a crash is a red for THIS job, never a silent gap
                        r = _own(None, slug, 'the check crashed in its lane: %s: %s' % (type(e).__name__, e))
                        with cv:
                            slots[i] = r
                            cv.notify_all()
                        return                   # this lane's Chrome is suspect: the other lane takes the rest
                    with cv:
                        slots[i] = r
                        cv.notify_all()
            finally:
                with cv:
                    done_lanes[0] += 1
                    cv.notify_all()

        threads = [threading.Thread(target=lane, args=(b,), name='verify-live-lane-%d' % n, daemon=True)
                   for n, b in enumerate(browsers)]
        for t in threads:
            t.start()
        printed = 0
        while printed < len(jobs):
            with cv:
                while slots[printed] is None and done_lanes[0] < 2:
                    cv.wait(1.0)          # a timeout, so SIGTERM/SIGINT reach the main thread
                r = slots[printed]
            if r is None:                 # both lanes are gone and nobody took this job
                r = slots[printed] = _own(None, jobs[printed][0], 'never checked: both lanes stopped before this screen')
            print_result(r)
            printed += 1
        for t in threads:
            t.join(5)
        return [_own(r, jobs[i][0]) for i, r in enumerate(slots)]
    finally:
        for b in browsers:
            b.close()


def changed_files(ref):
    try:
        out = subprocess.run(['git', '-C', ROOT, 'diff', '--name-only', ref],
                             capture_output=True, text=True)
        return [l.strip() for l in out.stdout.splitlines() if l.strip()]
    except Exception:
        return []


def head():
    try:
        return subprocess.run(['git', '-C', ROOT, 'rev-parse', 'HEAD'],
                              capture_output=True, text=True).stdout.strip()
    except Exception:
        return ''


def read_stamp():
    try:
        with open(STAMP) as f:
            return json.load(f)
    except Exception:
        return {}


def deploy_has_landed():
    """Is the LIVE site actually serving the code in this working copy?

    --stamp used to write the local git HEAD with no check at all. So the honest
    sequence (push, then verify) produced a DISHONEST stamp: Cloudflare Pages takes
    three to twenty-five minutes, the browser drove the PREVIOUS build, it passed,
    and the new commit was recorded as browser-checked. The gate then printed "a real
    browser has checked the venue screens on this build" and it was not true.

    That is the exact shape this repo exists to stamp out: a check that cannot fail,
    dressed as a green line. Caught 19 Sep 2026 while changing vp-session.js, which
    every console loads, and the stamp written at 12:31 that day was already false.
    (Harmlessly: that commit touched no screen file. The next one would not have been.)

    So compare what is LIVE against what is on disk, for the files the stamp is a
    claim about: the shared vp-*.js scripts and the screen pages. Any difference and
    the deploy has not landed, so there is nothing honest to stamp yet.

    Returns (ok, [list of files that differ]).
    """
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    watched = []
    appdir = os.path.join(ROOT, 'venueplay', 'app')
    for fn in sorted(os.listdir(appdir)):
        if fn.startswith('vp-') and fn.endswith('.js'):
            watched.append(('venueplay/app/' + fn, '/app/' + fn))
    # Cloudflare Pages serves .html at an EXTENSIONLESS path and 308s the .html form,
    # and index.html at the directory. Asking for the file name gets a redirect, which
    # read as "could not fetch" and would have failed the guard for the wrong reason.
    for rel in ('venueplay/tv.html', 'venueplay/app/index.html',
                'venueplay/app/members/host.html',
                # the four game walls the demo embeds and a venue puts on air
                'venueplay/app/trivia/screen.html', 'venueplay/app/musical/screen.html',
                'venueplay/app/raffle/screen.html', 'venueplay/app/members/screen.html',
                'venueplay/screen-check.html'):
        if not os.path.isfile(os.path.join(ROOT, rel)):
            continue
        path = '/' + rel.split('venueplay/', 1)[1]
        if path.endswith('/index.html'):
            path = path[:-len('index.html')]
        elif path.endswith('.html'):
            path = path[:-len('.html')]
        watched.append((rel, path))

    from livenorm import normalise   # ONE copy, shared with release-check.py (see tools/livenorm.py)

    stale = []
    for rel, path in watched:
        try:
            with io.open(os.path.join(ROOT, rel), 'rb') as f:
                mine = normalise(f.read())
        except (IOError, OSError):
            continue
        try:
            req = urllib.request.Request(SITE + path, headers={
                'User-Agent': 'verify-live', 'Cache-Control': 'no-cache'})
            live = normalise(urllib.request.urlopen(req, timeout=20).read())
        except Exception as e:
            stale.append('%s (could not fetch: %s)' % (rel, str(e)[:40]))
            continue
        if live != mine:
            stale.append(rel)
    return (not stale), stale


# ---- THE PLAYER PHONE'S VENUE LOGO, ON LIVE (INBOX 1023/1024, 2 Dec 2026) ----
# Dean: "how did that pass your testing?" Every rig test handed the phone a /join/info answer WITH a logo the
# live Worker never sent. This asks live itself, read only and signed out: tools/phonelogo.py says exactly what.
def _http(url, body=None, want='json'):
    data = None
    headers = {'User-Agent': 'verify-live (venueplay release check)', 'Cache-Control': 'no-cache'}
    if body is not None:
        data = json.dumps(body).encode()
        headers['Content-Type'] = 'application/json'
    req = urllib.request.Request(url, data=data, headers=headers, method='POST' if body is not None else 'GET')
    try:
        r = urllib.request.urlopen(req, timeout=20)
        st, ctype, raw = r.status, r.headers.get('Content-Type', ''), r.read(2000000)
    except urllib.error.HTTPError as e:
        st, ctype, raw = e.code, e.headers.get('Content-Type', '') if e.headers else '', b''
    if want == 'head':
        return st, ctype
    if want == 'text':
        return st, raw.decode('utf-8', 'replace')
    try:
        return st, json.loads(raw.decode('utf-8', 'replace') or 'null')
    except ValueError:
        return st, None


LIVE_FETCHERS = (lambda u: _http(u), lambda u, b: _http(u, b), lambda u: _http(u, want='head'),
                 lambda u: _http(u, want='text'))


def phone_logo_rows(fetchers=None):
    import phonelogo
    return phonelogo.run(*(fetchers or LIVE_FETCHERS))


def print_rows(title, rows):
    """Prints the rows; returns True when every one is green."""
    bad = [r for r in rows if not r[0]]
    print('  %s ... %s' % (title, ('%sOK%s' % (GREEN, OFF)) if not bad else ('%sNOT OK (%d of %d)%s' % (RED, len(bad), len(rows), OFF))))
    for ok, text, why in rows:
        if ok:
            print('      %sok%s   %s' % (GREEN, OFF, text))
        else:
            print('      %sFAIL%s %s' % (RED, OFF, text))
            if why:
                print('           %s%s%s' % (DIM, why, OFF))
    return not bad


def prove_phone_logo():
    """--prove: the phone-logo check against stubbed answers, no network, no Chrome. Each case must come out
    the colour it says: the fixed shape green, today's live shape (no logo_url on /join/info) and the other
    ways a phone ends up showing text red."""
    import phonelogo
    wrong = 0
    print('\n%sThe phone-logo check, proven on stubbed answers (no network)%s' % (YELL, OFF))
    for name, want, rows in phonelogo.prove():
        green = all(r[0] for r in rows)
        right = green == want
        wrong += 0 if right else 1
        print('  %s%s%s  %s: expected %s, got %s' % (GREEN if right else RED, 'ok  ' if right else 'FAIL', OFF,
                                                     name, 'green' if want else 'red', 'green' if green else 'red'))
    print('')
    if wrong:
        print('%sFAIL: %d case(s) came out the wrong colour. The check cannot be trusted.%s' % (RED, wrong, OFF))
        return 1
    print('%sproven: green on the fixed shape, red on today\'s live shape and every other way to lose the logo.%s'
          % (GREEN, OFF))
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--venue', action='append', default=[],
                    help='a slug to check; repeatable. Default: %s' % ', '.join(REAL_SCREENS))
    ap.add_argument('--all', action='store_true', help='every ACTIVE venue in the database')
    ap.add_argument('--only', choices=('venueplay', 'partyplay'),
                    help='check one product instead of both')
    ap.add_argument('--patience', type=int, default=300,
                    help='seconds to let one venue run before calling it unfinished')
    ap.add_argument('--stamp', action='store_true',
                    help='on a clean pass, record this commit in .verify-live.json')
    ap.add_argument('--two', action='store_true',
                    help='check two screens at a time, each in its own Chrome (never more than two). THE DEFAULT')
    ap.add_argument('--one', action='store_true',
                    help='check ONE screen at a time (the old single-pass run); the default is two at a time')
    ap.add_argument('--phone-logo', action='store_true',
                    help='ONLY the player-phone logo check on live: read-only HTTP, no Chrome, no stamp')
    ap.add_argument('--prove', action='store_true',
                    help='prove the phone-logo check on stubbed answers: no network, no Chrome')
    args = ap.parse_args()

    if args.prove or args.phone_logo:
        if args.stamp or args.only or args.venue or args.all or args.two or args.one or (args.prove and args.phone_logo):
            raise SystemExit('--prove and --phone-logo each run alone (no --stamp, --only, --venue, --all, --one, --two).')
        if args.prove:
            return prove_phone_logo()
        print('\n%sThe player phone\'s venue logo, on live (read only)%s' % (YELL, OFF))
        return 0 if print_rows('phone logo', phone_logo_rows()) else 1

    # A STAMP MEANS THE DEFAULT JOB LIST WAS SEEN. --stamp with --only, --venue or --all could
    # write the stamp after a PartyPlay-only run, or a test slug, after a tv.html change, and
    # the gate read it as "the venue screens were checked" (audit, 20 Sep 2026).
    if args.stamp and (args.only or args.venue or args.all):
        raise SystemExit('--stamp only records a DEFAULT run (both real venues and PartyPlay). '
                         'Drop --only/--venue/--all, or run without --stamp.')

    lanes = lanes_wanted(args.two, os.environ, args.one)

    venues = list(args.venue) or list(REAL_SCREENS)
    if args.all:
        sys.path.insert(0, os.path.join(ROOT, 'tools'))
        import urllib.request as u
        env = {}
        try:
            for line in open(os.path.expanduser('~/.gflam-migrate.env')):
                if '=' in line and not line.startswith('#'):
                    k, _, v = line.strip().partition('=')
                    env[k] = v
        except Exception:
            pass
        base, key = env.get('NEW_SUPABASE_URL'), env.get('NEW_SERVICE_KEY')
        if not base or not key:
            raise SystemExit('--all needs NEW_SUPABASE_URL and NEW_SERVICE_KEY in ~/.gflam-migrate.env')
        req = u.Request(base + '/rest/v1/vp_venues?select=slug&status=eq.active&order=slug',
                        headers={'apikey': key, 'Authorization': 'Bearer ' + key})
        venues = [v['slug'] for v in json.loads(u.urlopen(req, timeout=20).read())]

    # (label, url) pairs. The label is what gets printed and what goes in the stamp.
    jobs = []
    if args.only != 'partyplay':
        jobs += [(s, '%s/screen-check?venue=%s' % (SITE, s)) for s in venues]
    if args.only != 'venueplay' and not args.venue and not args.all:
        jobs.append(('partyplay', PARTYPLAY_CHECK))
    if args.only == 'partyplay':
        jobs = [('partyplay', PARTYPLAY_CHECK)]

    print('\n%sThe screen check, run in a real browser%s' % (YELL, OFF))
    print('%s  %d page(s). A venue watches its screen for 40 seconds and then checks the four\n'
          '  game walls; PartyPlay plays thirty balls of its practice run. Allow a minute or\n'
          '  two apiece.%s' % (DIM, len(jobs), OFF))
    print('%s  %s%s\n' % (DIM, 'TWO at a time, each in its own Chrome; printed in job order as each finishes.'
                                 if lanes == 2 and len(jobs) > 1 else 'One at a time.', OFF))

    results = run_jobs(jobs, args.patience, lanes)
    bad = [r for r in results if r['broke'] or any(x['kind'] == 'bad' for x in r['rows'])]
    # The player phone's venue logo (INBOX 1024): part of every default run, so release.py step 4 sees it.
    if args.only != 'partyplay':
        if not print_rows('phone logo', phone_logo_rows()):
            bad.append({'slug': 'phone-logo', 'broke': 'the player phone is not shown the venue logo', 'rows': []})
            results.append(bad[-1])
    print('')
    if bad:
        print('%sNOT OK. %d of %d screen(s) are wrong.%s' % (RED, len(bad), len(results), OFF))
        first = dict(jobs).get(bad[0]['slug'], SITE + '/screen-check')
        print('%s  Do not tell anybody this release is fine. Open\n'
              '  %s in a browser and watch it.%s' % (DIM, first, OFF))
        return 1

    print('%sEvery screen checked is painting what it should.%s' % (GREEN, OFF))
    if args.stamp:
        # REFUSE TO STAMP A BUILD THE BROWSER DID NOT SEE. See deploy_has_landed().
        landed, stale = deploy_has_landed()
        if not landed:
            print('')
            # This printed a NameError traceback (YEL for YELL) for its whole life, so the
            # one time it mattered the refusal read as a crash (audit, 20 Sep 2026).
            print('%sNOT STAMPED. The live site is not serving this working copy yet:%s'
                  % (YELL, OFF))
            for f in stale[:8]:
                print('   %s' % f)
            print('%s  Cloudflare Pages takes 3 to 25 minutes. The screens above were' % DIM)
            print('  checked against the PREVIOUS build, so stamping this commit would')
            print('  be a lie. Wait for the deploy and run this again.%s' % OFF)
            return 1
        with open(STAMP, 'w') as f:
            json.dump({'commit': head(), 'when': time.strftime('%Y-%m-%d %H:%M:%S'),
                       'venues': [r['slug'] for r in results]}, f, indent=2)
        print('%s  recorded in .verify-live.json for %s%s' % (DIM, head()[:8], OFF))
    return 0


if __name__ == '__main__':
    sys.exit(main())
