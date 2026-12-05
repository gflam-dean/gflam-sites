#!/usr/bin/env python3
"""CHECK-DEFS TELLS A REGEX FROM A DIVISION AFTER A WORD, AND HIDES NO CALL DOING IT (30 Nov 2026).

WHY THIS FILE EXISTS. partyplay-backend/check-defs.py (the definition check in the gate and in deploy-worker.py)
learned on 30 Nov that a slash after `return`, `typeof`, `case` and the like opens a regex, so the "checkout(" inside
`return /\\/checkout(\\?|$)/.test(u)` stopped reading as an undefined call. The independent review found it then
read three DIVISIONS as regexes and hid the missing call after them: `x.return / y` and `o.of / 2` (a property is a
value) and `var of = 6; of / 2` (`of`, `yield` and `await` are legal names in a plain script). These are the
reviewer's 8 snippets: each must be reported with exactly its missing call, and no word inside a real regex.

Run: python3 tools/check-defs-adversarial.test.py
"""
import os, re, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHECKER = os.path.join(ROOT, 'partyplay-backend', 'check-defs.py')

SNIPPETS = [
    ('a1', 'a regex after return: the missing call is found, the word inside the regex is not',
     'function ok(u) { return /\\/checkout(\\?|$)/.test(String(u)) && missingA(u); }', {'missingA'}),
    ('a2', 'x.return / y is a division (a property is a value)',
     'function f(x, y) { var z = x.return / y; missingB(z); return z / 2; }', {'missingB'}),
    ('a3', 'typeof(x) / 2 is a division (after a closing bracket)',
     'function f(x) { var h = typeof(x) / 2 + missingC(x) / 3; return h; }', {'missingC'}),
    ('a4', 'o.of / 2 is a division',
     'function f(o) { var r = o.of / 2 + missingD(o) / 4; return r; }', {'missingD'}),
    ('a5', 'o.in / 2 and o.delete / 3 are divisions',
     'function f(o) { var q = o.in / 2; var t = o.delete / 3 + missingE() / 5; return q + t; }', {'missingE'}),
    ('a6', 'typeof /x/ and a regex after ? are regexes, a real division between them is not',
     'function f(s) { if (typeof /x/ === "object") s = 1; var k = s / 2; missingF(k); '
     'return s ? /contact(\\?|$)/.test(s) : missingG(); }', {'missingF', 'missingG'}),
    ('a7', 'of is a legal name in a script: of / 2 is a division',
     'function f() { var of = 6; var v = of / 2 + missingH() / 3; return v; }', {'missingH'}),
    ('a8', 'case /a/ is a regex; myreturn / 2 (a name that only ENDS in return) is a division',
     'function f(n) { switch (n) { case /a/.test(n) ? 1 : 2: return 1; } var myreturn = 4; '
     'return myreturn / 2 + missingI() / 2; }', {'missingI'}),
]

bad = 0
ran = 0


def check(name, cond, detail=''):
    global bad, ran
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (('   ' + str(detail)) if detail else ''))
    if not cond:
        bad += 1


tmp = tempfile.mkdtemp(prefix='cdadv-')
try:
    paths = {}
    for key, _why, src, _want in SNIPPETS:
        p = os.path.join(tmp, key + '.js')
        with open(p, 'w') as fh:
            fh.write(src + '\n')
        paths[key] = p
    r = subprocess.run([sys.executable, '-B', CHECKER] + [paths[k] for k, _, _, _ in SNIPPETS],
                       capture_output=True, text=True, cwd=tmp, timeout=120)
    out = r.stdout + r.stderr
    found = {}
    for line in out.splitlines():
        m = re.match(r'\s*FAIL\s+(\S+)\s+calls but never defines: (.*)$', line)
        if m:
            found[os.path.basename(m.group(1))[:-3]] = {x.strip() for x in m.group(2).split(',')}
    check('the checker ran and refused (exit 1)', r.returncode == 1, 'rc %s' % r.returncode)
    for key, why, _src, want in SNIPPETS:
        got = found.get(key, set())
        check('%s: %s: reports exactly %s' % (key, why, ', '.join(sorted(want))), got == want,
              'got %s' % (', '.join(sorted(got)) or 'nothing'))
    check('8 files would throw, and the checker says so', '8 file(s) would throw a ReferenceError' in out,
          out.strip().splitlines()[-1] if out.strip() else 'no output')

    # A clean file stays clean: a regex after return with nothing missing reports nothing.
    clean = os.path.join(tmp, 'clean.js')
    with open(clean, 'w') as fh:
        fh.write('function g(u) { return /\\/contact(\\?|$)/.test(u); }\nfunction h(o) { return o.of / 2; }\n')
    r2 = subprocess.run([sys.executable, '-B', CHECKER, clean], capture_output=True, text=True, cwd=tmp, timeout=60)
    check('a clean file with a regex after return and a property division passes (exit 0)',
          r2.returncode == 0 and 'FAIL' not in r2.stdout, (r2.stdout + r2.stderr).strip()[-120:])
    # A5 CHECK R1 (5 Dec 2026). helpKnownVenueSender in the api Worker wrote `new Promise((resolve) => ...)`, and this
    # checker counts a FUNCTION's parameters as definitions but not an arrow's, so the gate said "calls but never
    # defines: resolve". Teaching the checker arrows was tried and dropped: three reviews found shapes where a new
    # reader hid a real missing call the old checker caught. The checker is unchanged; the Worker writes
    # `function (resolve)`. These two lines hold both halves: the shipped Worker is clean, and the arrow form is red.
    api = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')
    r5 = subprocess.run([sys.executable, '-B', CHECKER, api], capture_output=True, text=True, cwd=ROOT, timeout=120)
    check('R1: the shipped api Worker calls nothing it never defines (exit 0)', r5.returncode == 0,
          (r5.stdout + r5.stderr).strip()[-160:])
    with open(api, encoding='utf-8') as fh:
        api_src = fh.read()
    FORM = '  return await new Promise(function (resolve) {\n    let left = reads.length, done = false, timer = null;'
    arrow_copy = os.path.join(tmp, 'venueplay-api-FULL.js')
    with open(arrow_copy, 'w', encoding='utf-8') as fh:
        fh.write(api_src.replace(FORM, FORM.replace('function (resolve) {', '(resolve) => {'), 1))
    r6 = subprocess.run([sys.executable, '-B', CHECKER, arrow_copy], capture_output=True, text=True, cwd=tmp, timeout=120)
    m6 = re.search(r'calls but never defines: (.*)$', r6.stdout, re.M)
    check('R1: helpKnownVenueSender holds the function (resolve) form once, and written as (resolve) => the checker '
          'reports exactly resolve (still red: nothing in the checker excuses it)',
          api_src.count(FORM) == 1 and r6.returncode == 1 and m6 is not None and m6.group(1).strip() == 'resolve',
          'form found %d time(s); %s' % (api_src.count(FORM), (r6.stdout + r6.stderr).strip()[-160:]))
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print('')
print(('%d OF %d FAILED' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if bad else 0)
