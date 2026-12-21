#!/usr/bin/env python3
"""EVERY CHROME SUITE'S LOCAL TEST SERVER HAS A LISTEN QUEUE BIG ENOUGH FOR A WHOLE PAGE. Static, no Chrome, no network.

    python3 tools/listen-backlog.test.py

20 Dec 2026 (~/venue-enrich/builds/anyline-red-20dec.md): any-line-in-chrome went red at random because its local server kept
Python's default listen backlog of 5. The musical TV page asks for 20 scripts at once, the kernel refused some on a busy Mac,
Chrome reported them as status 0 with no error on the page, and the TV read no venue. A harness fault that looks like a product
one (the same one tools/browser-rig/rig.py Server fixed on 26 Oct 2026). Eleven more suites had it; this keeps it from coming back.

Rule, for every tools/*chrome*.py that makes a local server (ThreadingHTTPServer, HTTPServer, ThreadingTCPServer, TCPServer):
  * `NAME = ...Server(...)` is followed within 3 lines by `NAME.socket.listen(N)` with N >= 64; or
  * a class built on a Server class sets `request_queue_size = N` (N >= 64) within 3 lines; or
  * the suite uses rig.Server, which already has 128.
A new suite that makes a server the default way fails this.
"""
import glob, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, 'tools')
MIN = 64
MAKES = re.compile(r'^\s*(\w+)\s*=\s*(?:[\w.]*\.)?(?:Threading)?(?:HTTP|TCP)Server\(')
CLASS = re.compile(r'^\s*class\s+\w+\(([^)]*(?:HTTP|TCP)Server[^)]*)\)\s*:')


def sites(text):
    """(line number, kind, name) of every server this file makes by hand."""
    out = []
    for i, line in enumerate(text.splitlines()):
        if line.lstrip().startswith('#'):
            continue
        m = MAKES.match(line)
        if m:
            out.append((i, 'make', m.group(1)))
        elif CLASS.match(line):
            out.append((i, 'class', None))
    return out


def bad_sites(text):
    lines = text.splitlines()
    bad = []
    for i, kind, name in sites(text):
        window = '\n'.join(lines[i:i + 4])   # the make line itself counts: `srv = ...; srv.socket.listen(128)`
        if kind == 'make':
            m = re.search(r'\b%s\.socket\.listen\((\d+)\)' % re.escape(name), window)
        else:
            m = re.search(r'\brequest_queue_size\s*=\s*(\d+)', window)
        if not (m and int(m.group(1)) >= MIN):
            bad.append((i + 1, lines[i].strip()))
    return bad


PASS, FAIL = [0], [0]


def ok(label, good, detail=''):
    (PASS if good else FAIL)[0] += 1
    print('  %s  %s%s' % ('PASS' if good else 'FAIL', label, ('  (%s)' % detail) if detail else ''))


def main():
    files = sorted(set(glob.glob(os.path.join(TOOLS, '*chrome*.py')) + glob.glob(os.path.join(TOOLS, '*chrome*.test.py'))))
    ok('there are Chrome suites to look at', len(files) > 20, '%d files' % len(files))
    seen = 0
    for f in files:
        text = open(f, encoding='utf-8').read()
        n = len(sites(text))
        seen += n
        bad = bad_sites(text)
        ok('%s: %d hand-made server(s), none on the default backlog of 5' % (os.path.basename(f), n), not bad,
           '; '.join('line %d: %s' % b for b in bad))
    ok('the scan sees servers at all (a regex that matches nothing proves nothing)', seen >= 20, '%d found' % seen)
    # the scan itself can fail: the old shape is caught, the fixed shapes pass
    ok('self-check: the default server is caught', bool(bad_sites("srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site)\nthreading.Thread(target=srv.serve_forever).start()\n")))
    ok('self-check: listen(128) passes', not bad_sites("srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site)\nsrv.socket.listen(128)\n"))
    ok('self-check: listen(5) is caught', bool(bad_sites("srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site)\nsrv.socket.listen(5)\n")))
    ok('self-check: a class with request_queue_size passes, one without is caught',
       not bad_sites("class S(http.server.ThreadingHTTPServer):\n    request_queue_size = 64\n") and
       bool(bad_sites("class S(http.server.ThreadingHTTPServer):\n    daemon_threads = True\n")))
    total = PASS[0] + FAIL[0]
    print(('\nALL %d CHECKS PASSED' % total) if not FAIL[0] else ('\n%d of %d checks passed' % (PASS[0], total)))
    sys.exit(1 if FAIL[0] else 0)


if __name__ == '__main__':
    main()
