#!/usr/bin/env python3
"""A SHARED SCRIPT IS LOADED BY EVERY PAGE THAT NEEDS IT, BEFORE THE SCRIPT THAT CALLS IT (18 Nov 2026).

The repo rule is the same answer in one place. Moving a rule into one shared file only helps if every
page that runs a caller actually loads that file; a page that misses it gets the caller with nothing
behind it. The first one: the same-tab note (security review of feature/no-second-signin, 18 Nov
2026, MUST FIX 1) was written out in vp-start.js AND vp-oneclick.js. It now lives only in
/app/vp-sametab.js (window.VPSameTab). Rebuilt on today's code 1 Dec 2026 (Jobs row 486), with the quick
game's code step (vp-quick.js, quick.html) as a third caller.

Found, not listed, so a new page or a new caller is covered the day it is added:
  1. every script under venueplay/ that names the shared global is a known caller
  2. every page in the repo (an .html file, or a Worker or script that writes one) that loads a
     caller also loads the shared file, BEFORE the caller
  3. each caller is loaded by at least one page (so a renamed path cannot make 2 pass by finding none)
  4. the shared file defines its global, and no caller writes the rule out again

    python3 tools/shared-scripts-loaded.test.py
"""
import io, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# shared file -> the global it defines, the scripts that call it, and text only the shared copy may hold
SHARED = {
    '/app/vp-sametab.js': {
        'global': 'VPSameTab',
        'callers': ['/app/vp-start.js', '/app/vp-quick.js', '/app/vp-oneclick.js'],
        'only_here': ['vpGoSameTab'],
    },
}
SKIP_DIRS = {'.git', 'node_modules', 'tools', '.claude', '.wrangler'}

ran = bad = 0
def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    if cond: print('  ok   ' + name)
    else:
        bad += 1
        print('  FAIL ' + name + ('   saw: %s' % (saw,) if saw != '' else ''))

def rd(p): return io.open(p, encoding='utf-8', errors='replace').read()

def walk(exts):
    for d, ds, fs in os.walk(ROOT):
        ds[:] = sorted(x for x in ds if x not in SKIP_DIRS)
        for f in sorted(fs):
            if f.endswith(exts):
                yield os.path.join(d, f)

def tag(src):
    return re.compile(r'<script\b[^>]*\bsrc=["\']' + re.escape(src) + r'(?:\?[^"\']*)?["\']', re.I)

for shared, rule in SHARED.items():
    print('%s (window.%s)' % (shared, rule['global']))
    path = os.path.join(ROOT, 'venueplay', shared.lstrip('/'))
    body = rd(path) if os.path.isfile(path) else ''
    ok('the shared file is there and defines window.%s' % rule['global'],
       re.search(r'\broot\.' + rule['global'] + r'\s*=', body) is not None, shared)

    # 1. every script that names the global is a known caller
    callers = set(rule['callers'])
    users = []
    for p in walk(('.js',)):
        rel = '/' + os.path.relpath(p, os.path.join(ROOT, 'venueplay')).replace(os.sep, '/')
        if not p.startswith(os.path.join(ROOT, 'venueplay') + os.sep) or rel == shared:
            continue
        if re.search(r'\b' + rule['global'] + r'\b', rd(p)):
            users.append(rel)
    ok('every script that calls window.%s is a listed caller (a new one is added here, so its pages are checked)' % rule['global'],
       set(users) <= callers and bool(users), sorted(set(users) - callers) or users)

    # 4. no caller keeps its own copy
    for c in rule['callers']:
        cp = os.path.join(ROOT, 'venueplay', c.lstrip('/'))
        cb = rd(cp) if os.path.isfile(cp) else ''
        held = [w for w in rule['only_here'] if w in cb]
        ok('%s calls window.%s and keeps no copy of its own' % (c, rule['global']),
           bool(cb) and rule['global'] in cb and not held, held or c)

    # 2 + 3. every page that loads a caller loads the shared file first
    need = {c: [] for c in rule['callers']}
    missing = []
    for p in walk(('.html', '.js')):
        rel = os.path.relpath(p, ROOT)
        text = rd(p)
        st = tag(shared).search(text)
        for c in rule['callers']:
            for m in tag(c).finditer(text):
                need[c].append(rel)
                if not st or st.start() > m.start():
                    missing.append('%s loads %s %s' % (rel, c, 'with no ' + shared if not st else 'before ' + shared))
    for c in rule['callers']:
        ok('%s is loaded by at least one page: %s' % (c, ', '.join(sorted(set(need[c]))) or 'none'), bool(need[c]))
    ok('every page that loads a caller loads %s before it' % shared, not missing, '; '.join(missing))

print('')
if bad:
    print('%d of %d checks FAILED' % (bad, ran))
    sys.exit(1)
print('ALL %d CHECKS PASSED' % ran)
