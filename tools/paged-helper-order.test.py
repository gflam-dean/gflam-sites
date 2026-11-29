#!/usr/bin/env python3
"""D6'S HELPER PATH, DRIVEN WITH THE SHAPES THAT FOOLED IT (30 Nov 2026).

WHY THIS FILE EXISTS. D6 (paged reads are ordered) learned on 30 Nov to read an &order= in a local query helper's
body (optinQ in vpaOptinCsv). The independent review of final4 ran 16 fixtures through it and 6 that must be red
passed: an order= in a trailing // comment, a neighbour statement's order= read into a helper whose line ended in a
comment, another function written `const g = async (env) => {` or `export async function`, an order= in a template
literal for another table, and an order= that is only a string tested. Each fixture is here, run through the real
function by the same statement reader D6 uses, plus the real optinQ in venueplay-api-FULL.js, which must still pass.

Run: python3 tools/paged-helper-order.test.py
"""
import importlib.util, io, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('rc', os.path.join(ROOT, 'tools', 'release-check.py'))
rc = importlib.util.module_from_spec(spec)
sys.argv = ['release-check.py', '--no-run']          # importing must not run the gate
try:
    spec.loader.exec_module(rc)
except SystemExit:
    pass

bad = 0
ran = 0


def check(name, cond, detail=''):
    global bad, ran
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (('   ' + str(detail)) if detail else ''))
    if not cond:
        bad += 1


def scan(text, pattern=r"vpaSelectAll\(env, '([a-z_]+)'"):
    """D6's own loop (release-check.py, 'paged reads in %s are ordered'): the statement read to its ');' (12 lines),
    then the helper path when the statement itself carries no order=."""
    glines = text.splitlines()
    unordered, seen, via = [], 0, []
    for i, ln in enumerate(glines):
        m = re.search(pattern, ln)
        if not m:
            continue
        seen += 1
        stmt, j = '', i
        while j < len(glines) and j < i + 12:
            stmt += glines[j]
            if glines[j].rstrip().endswith(');'):
                break
            j += 1
        if 'order=' not in stmt:
            if rc.paged_query_helper_ordered(glines, i, stmt):
                via.append(i + 1)
            else:
                unordered.append(i + 1)
    return seen, unordered, via


CALL = "  rows = await vpaSelectAll(env, 't_x', q('a,b'));"
FIX = [
    ('control: a helper WITH &order= passes',
     "async function f(env) {\n  const q = (c) => 'select=' + c + '&order=id.asc';\n" + CALL + "\n}\n", True),
    ('order only in a full-line // comment is red',
     "async function f(env) {\n  const q = (c) => 'select=' + c\n    // + '&order=id.asc'\n    ;\n" + CALL + "\n}\n", False),
    ('order only in a /* */ comment is red',
     "async function f(env) {\n  const q = (c) => 'select=' + c /* &order=id.asc */;\n" + CALL + "\n}\n", False),
    ('order only in a TRAILING // comment is red',
     "async function f(env) {\n  const q = (c) => 'select=' + c; // TODO add &order=id.asc\n" + CALL + "\n}\n", False),
    ('a helper with no order is red',
     "async function f(env) {\n  const q = (c) => 'select=' + c;\n" + CALL + "\n}\n", False),
    ('the ordered helper in ANOTHER function (a function line between) is red',
     "async function g(env) {\n  const q = (c) => 'select=' + c + '&order=id.asc';\n}\nasync function f(env) {\n"
     + CALL + "\n}\n", False),
    ('another function written `const g = async (env) => {` is a boundary: red',
     "const g = async (env) => {\n  const q = (c) => 'select=' + c + '&order=id.asc';\n};\nconst f = async (env) => {\n"
     + CALL + "\n};\n", False),
    ('another function written `export async function` is a boundary: red',
     "export async function g(env) {\n  const q = (c) => 'select=' + c + '&order=id.asc';\n}\n"
     "export async function f(env) {\n" + CALL + "\n}\n", False),
    ('a helper 41 lines up is out of reach: red',
     "async function f(env) {\n  const q = (c) => 'select=' + c + '&order=id.asc';\n" + "  x();\n" * 40 + CALL + "\n}\n",
     False),
    ('a helper exactly 40 lines up passes (by design)',
     "async function f(env) {\n  const q = (c) => 'select=' + c + '&order=id.asc';\n" + "  x();\n" * 39 + CALL + "\n}\n",
     True),
    ('two helpers, the call uses the unordered one: red',
     "async function f(env) {\n  const q = (c) => 'select=' + c;\n  const r = (c) => 'select=' + c + '&order=id.asc';\n"
     + CALL + "\n}\n", False),
    ('two helpers, the unordered one\'s line ends in a comment, ordered one next: red',
     "async function f(env) {\n  const q = (c) => 'select=' + c;   // plain\n"
     "  const r = (c) => 'select=' + c + '&order=id.asc';\n" + CALL + "\n}\n", False),
    ('shadowed: the nearer q is unordered, a farther q ordered: red',
     "async function f(env) {\n  const q = (c) => 'select=' + c + '&order=id.asc';\n  {\n  const q = (c) => 'select=' + c;\n"
     + CALL + "\n  }\n}\n", False),
    ('order= in a template literal for ANOTHER table inside the helper is red',
     "async function f(env) {\n  const q = (c) => 'select=' + c + (log(`read t_other?order=id.asc`), '');\n" + CALL + "\n}\n",
     False),
    ('order= only as a string tested (c.includes(\'order=\')) is red',
     "async function f(env) {\n  const q = (c) => (c.includes('order=') ? c : 'select=' + c);\n" + CALL + "\n}\n", False),
    ('the helper ends at its ;, another statement\'s order= after it is red',
     "async function f(env) {\n  const q = (c) => 'select=' + c\n    + '&limit=5';\n  const z = 'order=';\n" + CALL + "\n}\n",
     False),
]

for name, text, want_pass in FIX:
    seen, un, via = scan(text)
    got_pass = seen == 1 and not un
    check(name, got_pass == want_pass, 'seen %d, %s' % (seen, 'passed' if got_pass else 'red at line %s' % un))

# More shapes the hardening names, beyond the review's 16.
MORE = [
    ('a method head `async load(env) {` is a boundary: red',
     "class A {\n  async other(env) {\n    const q = (c) => 'select=' + c + '&order=id.asc';\n  }\n  async load(env) {\n"
     + CALL + "\n  }\n}\n", False),
    ('`= function (env) {` is a boundary: red',
     "async function g(env) {\n  const q = (c) => 'select=' + c + '&order=id.asc';\n  const h = function (env) {\n"
     + CALL + "\n  };\n}\n", False),
    ('an if/try block between helper and call is NOT a boundary: passes',
     "async function f(env) {\n  const q = (c) => 'select=' + c + '&order=id.asc';\n  if (x) {\n    try {\n" + CALL
     + "\n    } catch (_) { }\n  }\n}\n", True),
    ('a // inside a quoted string is not a comment: the order after it still counts',
     "async function f(env) {\n  const q = (c) => 'u=https://x/' + c + '&order=id.asc';\n" + CALL + "\n}\n", True),
    ('a ; inside a quoted string does not end the body',
     "async function f(env) {\n  const q = (c) => 'a=1;b' + c\n    + '&order=id.asc';\n" + CALL + "\n}\n", True),
    ('two statements on one line: the second one\'s order is not the helper\'s: red',
     "async function f(env) {\n  const q = (c) => 'select=' + c; const z = '&order=id.asc';\n" + CALL + "\n}\n", False),
    ('a multi-line helper with a /* */ comment between, order after it, passes (the optinQ shape)',
     "async function f(env) {\n  const q = (c) => 'venue_id=in.(1)' +\n    ')&select=' + c\n    /* ties: a total order\n"
     "       over two lines */\n    + '&order=a.desc,b.asc';\n" + CALL + "\n}\n", True),
    ('a quoted \'&order= inside a /* */ comment is red',
     "async function f(env) {\n  const q = (c) => 'select=' + c /* + '&order=id.asc' */;\n" + CALL + "\n}\n", False),
    ('no semicolons: the helper ends where the next const starts, its neighbour\'s order is not its own: red',
     "async function f(env) {\n  const q = (c) => 'select=' + c\n  const r = (c) => 'select=' + c + '&order=id.asc'\n"
     + CALL + "\n}\n", False),
    ('`export default async function` is a boundary: red',
     "async function g(env) {\n  const q = (c) => 'select=' + c + '&order=id.asc';\n}\nexport default async function f(env) {\n"
     + CALL + "\n}\n", False),
    ('double-quoted "&order= passes',
     'async function f(env) {\n  const q = (c) => "select=" + c + "&order=id.asc";\n' + CALL + "\n}\n", True),
]
for name, text, want_pass in MORE:
    seen, un, via = scan(text)
    got_pass = seen == 1 and not un
    check(name, got_pass == want_pass, 'seen %d, %s' % (seen, 'passed' if got_pass else 'red at line %s' % un))

# THE REAL CODE. optinQ really is ordered (api-FULL, vpaOptinCsv): its three reads must still pass through the
# helper path, and nothing else in either Worker may change verdict.
api = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')
game = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-game.js')
with io.open(api, encoding='utf-8') as fh:
    api_src = fh.read()
with io.open(game, encoding='utf-8') as fh:
    game_src = fh.read()
seen, un, via = scan(api_src)
check('the real api-FULL: every vpaSelectAll read is ordered', seen > 100 and not un, 'seen %d, unordered %s' % (seen, un))
check('the real optinQ reads pass through the helper path (3 of them, in vpaOptinCsv)', len(via) == 3, 'via %s' % via)
check('each of them really is an optinQ( call',
      all('optinQ(' in api_src.splitlines()[n - 1] for n in via), via)
seen, un, via = scan(game_src, r"sbGetAll\(env, '([a-z_]+)'")
check('the real game Worker: every sbGetAll read is ordered, none by the helper path',
      seen > 20 and not un and not via, 'seen %d, unordered %s, via %s' % (seen, un, via))

# And taking the order out of the real optinQ turns all three red (what the prove row breaks).
anchor = "      + '&order=opted_in_at.desc,email.asc,mobile.asc,src.asc,row_id.asc';"
check('the optinQ order line is found exactly once', api_src.count(anchor) == 1, api_src.count(anchor))
seen, un, via = scan(api_src.replace(anchor, "      + '';"))
check('without its order, optinQ\'s three reads go red', len(un) == 3 and not via, 'unordered %s' % un)
seen, un, via = scan(api_src.replace(anchor, "      // + '&order=opted_in_at.desc,email.asc,mobile.asc,src.asc,row_id.asc';\n      + '';"))
check('with its order only in a // comment, optinQ\'s three reads go red', len(un) == 3 and not via, 'unordered %s' % un)

print('')
print(('%d OF %d FAILED' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if bad else 0)
