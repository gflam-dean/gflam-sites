#!/usr/bin/env python3
"""tools/switched-on.py, driven OFFLINE with the answers a broken or switched-off production would give (INBOX 1029).

The live probe can only ever see today's answer, so every way it can go wrong is handed to it here (the same reason as
redirect-verdict.test.py). The pages are the REPO's own (venueplay/nsw.html, index.html, quick.html,
app/raffle/host.html), so a page that loses its start form, a guard script or its widget box turns this red before a
release, and the marks the live check looks for are proven to exist in what ships. No network: get() is a stub.

Run: python3 tools/switched-on.test.py
"""
import importlib.util, io, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('switched_on', os.path.join(ROOT, 'tools', 'switched-on.py'))
so = importlib.util.module_from_spec(spec)
spec.loader.exec_module(so)

bad = 0
ran = 0


def check(name, cond, detail=''):
    global bad, ran
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (('   ' + str(detail)) if detail else ''))
    if not cond:
        bad += 1


def page(rel):
    return io.open(os.path.join(ROOT, 'venueplay', rel), encoding='utf-8').read()


NSW, INDEX, QUICK, RAFFLE = page('nsw.html'), page('index.html'), page('quick.html'), page('app/raffle/host.html')
# The repo's raffle console defaults the countdown ON since 2 Dec 2026 (Dean, INBOX 1029 (4)); live before that release
# said cdOn:false. world() answers like live BEFORE the release; the repo page itself is the switched-on answer.
RAFFLE_OFF = RAFFLE.replace('cdOn:true', 'cdOn:false')
KEY = '0x4AAAAAAAB' + 'cDeFgHiJkLmN'   # the shape of a Turnstile site key, made up


def world(**over):
    """A production that answers like today's repo with the switches as given; over replaces one URL's answer."""
    ans = {
        so.SITE + '/nsw': (200, NSW), so.SITE + '/': (200, INDEX), so.SITE + '/quick': (200, QUICK),
        so.API + '/help/config?brand=venueplay': (200, json.dumps({'turnstile': None})),
        so.API + '/help/closure': (200, json.dumps({'closure': None})),
        so.SITE + '/app/raffle/host.html': (200, RAFFLE_OFF),
    }
    for k, v in over.items():
        ans[{'nsw': so.SITE + '/nsw', 'home': so.SITE + '/', 'quick': so.SITE + '/quick',
             'config': so.API + '/help/config?brand=venueplay', 'closure': so.API + '/help/closure',
             'raffle': so.SITE + '/app/raffle/host.html'}[k]] = v
    asked = []

    def get(url):
        asked.append(url)
        if url not in ans:
            raise AssertionError('the check asked something it should not: ' + url)
        return ans[url]
    get.asked = asked
    return get


def kinds(rows):
    return {label: (kind, detail) for kind, label, detail in rows}


def fails(rows):
    return [(label, detail) for kind, label, detail in rows if kind == 'fail']


BEFORE, INSIDE, AFTER = '2026-12-04', '2026-12-20', '2026-12-29'
CLOSURE_OK = json.dumps({'closure': {'text': 'We are closed on Fri 25 Dec and will reply from Mon 28 Dec.', 'back_on': '2026-12-28',
                                     'dates': ['2026-12-25'], 'closed_now': False}})

# 1. TODAY'S REPO, NOTHING SWITCHED ON YET, NOTHING EXPECTED: nothing red (Friday's gate runs before main sets anything).
g = world()
rows = so.run(g, BEFORE, set())
check('the repo pages carry every mark the live check looks for, and nothing switched off is red', fails(rows) == [], fails(rows))
k = kinds(rows)
check('the site key off is a note, not red', k['the robot check site key (TURNSTILE_SITEKEY)'][0] == 'note')
check('before 18 Dec the closed date is a note saying when it becomes visible',
      k['the Christmas closed date (VPA_CLOSED_DATES)'] == ('note', 'not visible until 2026-12-18: not judged (VP_EXPECT_ON does not name it)'),
      k['the Christmas closed date (VPA_CLOSED_DATES)'])
check('a raffle console that defaults off (live before the release) is read as a note', k['the raffle countdown default for a venue that never chose'][0] == 'note')
check('the free start switch is always a note (only a POST could tell)', k['the free start switch (SEND_SMS_HOOK_URL + SECRET)'][0] == 'note')
check('it asks only public GETs of the six known addresses', sorted(set(g.asked)) == sorted([
    so.SITE + '/nsw', so.SITE + '/', so.SITE + '/quick', so.API + '/help/config?brand=venueplay', so.API + '/help/closure',
    so.SITE + '/app/raffle/host.html']), g.asked)

# 2. EXPECTED BUT OFF: red, one line each.
rows = so.run(world(), BEFORE, {'turnstile', 'countdown'})
f = dict(fails(rows))
check('VP_EXPECT_ON=turnstile with no site key is red', 'the robot check site key (TURNSTILE_SITEKEY)' in f, f)
check('VP_EXPECT_ON=countdown with cdOn:false is red', 'the raffle countdown default for a venue that never chose' in f, f)
check('a closed date not visible yet is not red even when expected before 18 Dec',
      'the Christmas closed date (VPA_CLOSED_DATES)' not in dict(fails(so.run(world(), BEFORE, {'closed'}))))

# 3. SWITCHED ON: ok.
rows = so.run(world(config=(200, json.dumps({'turnstile': KEY})), raffle=(200, RAFFLE)),
              BEFORE, {'turnstile', 'countdown'})
k = kinds(rows)
check('a site key handed out is ok when expected', k['the robot check site key (TURNSTILE_SITEKEY)'][0] == 'ok' and not fails(rows), fails(rows))
check('cdOn:true is ok when expected', k['the raffle countdown default for a venue that never chose'][0] == 'ok')
check('this tree\'s raffle console defaults the countdown ON, with one default (Dean 2 Dec 2026, INBOX 1029 (4))',
      so.countdown_verdict(200, RAFFLE) == ('on', None), so.countdown_verdict(200, RAFFLE))

# 4. THE CHRISTMAS WINDOW judges itself.
f = dict(fails(so.run(world(), INSIDE, set())))
check('inside the window a null closure is red even when nobody expected it', 'the Christmas closed date (VPA_CLOSED_DATES)' in f, f)
wrong = json.dumps({'closure': {'text': 'We are closed on Mon 28 Dec and will reply from Tue 29 Dec.', 'back_on': '2026-12-29', 'dates': ['2026-12-28']}})
f = dict(fails(so.run(world(closure=(200, wrong)), INSIDE, set())))
check('inside the window a closure that does not name 25 Dec is red', 'the Christmas closed date (VPA_CLOSED_DATES)' in f, f)
rows = so.run(world(closure=(200, CLOSURE_OK)), INSIDE, {'closed'})
check('inside the window the real closure is ok', kinds(rows)['the Christmas closed date (VPA_CLOSED_DATES)'][0] == 'ok' and not fails(rows), fails(rows))
check('after the window a null closure is quiet again', fails(so.run(world(), AFTER, set())) == [])
check('the window is the Worker\'s: 7 days before 25 Dec until Mon 28 Dec', so.CLOSED_WINDOW == ('2026-12-18', '2026-12-28'))
check('an odd closure shape is red (not a list of dates)',
      bool(fails(so.run(world(closure=(200, json.dumps({'closure': {'text': 'We are closed on x', 'back_on': '2026-12-28', 'dates': '2026-12-25'}}))), BEFORE, set()))))

# 5. BROKEN WIRING IS RED WITH NO EXPECTATION AT ALL.
def red_for(label_part, **over):
    f = fails(so.run(world(**over), BEFORE, set()))
    return any(label_part in l for l, _ in f), f


for name, mark in (('the start form', 'id="st-form"'), ('the start script', 'src="/app/vp-start.js"'), ('the start widget box', 'id="st-ts"')):
    r, f = red_for('free start form', nsw=(200, NSW.replace(mark, 'x')))
    check('the offer page losing %s is red' % name, r, f)
for name, mark in (('the contact guard', 'src="/app/vp-contact-guard.js"'), ('the checkout guard', 'src="/app/vp-checkout-guard.js"'),
                   ('the contact widget box', 'data-ct-ts')):
    r, f = red_for('home page carries', home=(200, INDEX.replace(mark, 'x')))
    check('the home page losing %s is red' % name, r, f)
r, f = red_for('/quick carries', quick=(200, QUICK.replace('id="qTs"', 'x')))
check('/quick losing its widget box is red', r, f)
r, f = red_for('offer page carries the free start', nsw=(404, NSW))
check('the offer page answering 404 is red BY ITS STATUS, even with every mark in the body', r and any('not 200' in d for _, d in f), f)
r, f = red_for('/help/config', config=(500, 'oops'))
check('/help/config erroring is red', r, f)
r, f = red_for('/help/config', config=(200, json.dumps({'turnstile': '<script>'})))
check('/help/config handing out something that cannot be a key is red', r, f)
r, f = red_for('/help/config', config=(200, '<html>home page</html>'))
check('/help/config answering a page instead of JSON is red', r, f)
r, f = red_for('/help/closure', closure=(404, ''))
check('/help/closure missing is red', r, f)
r, f = red_for('countdown default', raffle=(200, RAFFLE_OFF.replace('cdOn:false', 'cdOn:G.x')))
check('a raffle console whose default cannot be read is red (re-aim, never a silent pass)', r, f)
r, f = red_for('countdown default', raffle=(200, RAFFLE_OFF + ' cdOn:true '))
check('two countdown defaults is red', r, f)

# 6. THE COMMAND LINE and VP_EXPECT_ON are read before anything is asked.
check('--help and -h print the doc', so.parse_cmdline(['--help']) == 'help' and so.parse_cmdline(['-h']) == 'help')
check('any other word refuses (2)', so.parse_cmdline(['--go']) == 2 and so.parse_cmdline(['turnstile']) == 2)
check('no words goes on (0)', so.parse_cmdline([]) == 0)
e, b = so.expectations('Turnstile, closed,countdown')
check('VP_EXPECT_ON is read case-blind with spaces', e == {'turnstile', 'closed', 'countdown'} and not b, (e, b))
e, b = so.expectations('turnstyle')
check('a misspelt VP_EXPECT_ON name is refused, never silently nothing', b == ['turnstyle'], b)
check('the free start can never be expected (not visible from outside)', 'start' not in so.EXPECTABLE)
saved = so.run
so.run = lambda *a: (_ for _ in ()).throw(AssertionError('asked'))
try:
    os.environ['VP_EXPECT_ON'] = 'nope'
    out = io.StringIO(); old = sys.stdout; sys.stdout = out
    try:
        code_bad_env = so.main([])
        code_flag = so.main(['--push'])
    finally:
        sys.stdout = old
    check('main refuses a bad VP_EXPECT_ON and a stray flag with 2, before any request', code_bad_env == 2 and code_flag == 2)
finally:
    so.run = saved
    os.environ.pop('VP_EXPECT_ON', None)
check('Brisbane\'s date is UTC+10 (14:30 UTC on 17 Dec is 18 Dec in Brisbane)', so.today_brisbane(1797517800) == '2026-12-18',
      so.today_brisbane(1797517800))

print('')
print(('%d OF %d FAILED' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if bad else 0)
