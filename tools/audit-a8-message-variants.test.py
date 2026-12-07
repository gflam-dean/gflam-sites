#!/usr/bin/env python3
"""tools/audit-a8-message-variants.py, proven (audit tools, 4 Dec 2026).

  1. THE THREE MESSAGE RULES on hand-made messages: A8-HI (a text or email that does not greet "Hi <first>,"), A8-SIGN (Dean
     signing for a venue whose manager is not Dean), A8-HELP (the support number twice: A2's R4 on a message), each broken
     and kept; the help line wordings list counts the one line wrapped over two lines as the one.
  2. THE MATRIX on THIS tree's Worker, rendered under jsc on a fixed date (4 Dec 2026): three clocks (Brisbane, Sydney's and
     Perth's month-end moments), account manager present AND absent, deal AND no deal, the venue / group / host-billed
     templates; a no-manager message is judged against "the venueplay team".
  3. WHAT IS NOT RENDERED is said: a Worker sender the run does not render is named (read from the Worker, so a new one
     shows on its own); the switches the rendered functions read are listed (a fake Worker with a switch shows it).
  4. THE COMMAND LINE: -h, --help, an unknown flag: usage, exit 2, nothing rendered.
No network (jsc has none), no database, nothing sent, nothing written outside a temp dir. This suite does not ask the tree
to PASS: the variants table is the audit's finding list, and the Tuesday tree carries known ones.

Run: python3 tools/audit-a8-message-variants.test.py
"""
import contextlib, datetime, importlib.util, io, json, os, re, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('a8', os.path.join(ROOT, 'tools', 'audit-a8-message-variants.py'))
a8 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(a8)

bad = ran = 0


def check(name, cond, detail=''):
    global bad, ran
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (('   ' + str(detail)[:500]) if (detail and not cond) else ''))
    if not cond:
        bad += 1


JAN = {'code': 'OFFER-JAN-2027', 'day': '31 January', 'rate': '$2.50', 'standard': '$3.00'}
DAY = datetime.date(2026, 12, 4)
HELP = 'Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).'
SIG = '\n\nCheers,\n%s\nvenueplay.com.au\n'


def judge(m):
    m = dict({'sample': 'typical', 'first': 'Nicole', 'signer_rule': 'account_manager', 'manager': 'Harry Finch'}, **m)
    return a8.judge_all(m, JAN, DAY)


def rules(found, sev=None):
    return sorted(set(f['rule'] for f in found if sev is None or f['severity'] == sev))


print('1. THE THREE MESSAGE RULES')
r, f = judge({'id': 'x', 'channel': 'sms', 'text': 'Your venueplay is ready: venueplay.com.au/s/ABC'})
check('A8-HI: a text that does not open "Hi Nicole," is found', 'A8-HI' in rules(f), f)
r, f = judge({'id': 'x', 'channel': 'sms', 'text': 'Hi Nicole, your venueplay is ready: venueplay.com.au/s/ABC'})
check('A8-HI: "Hi Nicole, ..." passes', 'A8-HI' not in rules(f), f)
r, f = judge({'id': 'x', 'channel': 'email', 'text': 'Your venueplay is ready\n\nHello there,\n\nIt is ready.' + SIG % 'Harry'})
check('A8-HI: an email whose greeting is not "Hi Nicole," is found (a heading above it is fine)', 'A8-HI' in rules(f), f)
r, f = judge({'id': 'x', 'channel': 'email', 'text': 'Your venueplay is ready\n\nHi Nicole,\n\nIt is ready.' + SIG % 'Harry'})
check('A8-HI: a heading then "Hi Nicole," passes', 'A8-HI' not in rules(f) and r == [], (r, f))
# A8-HI ALLOW (5 Dec 2026): the ONE text whose opening is Dean's own 6 Nov words (builds/row-915-plan-27nov.md:15)
DEAN_OPEN = "Welcome to venueplay! Your account for Lunatic Hotel & Motel is ready. Sign in any time at venueplay.com.au/app, we'll text a code to this mobile."
r, f = judge({'id': 'website_ready_text', 'channel': 'sms', 'text': DEAN_OPEN})
check('A8-HI allow: website_ready_text with Dean\'s own opening is not flagged', 'A8-HI' not in rules(f), f)
r, f = judge({'id': 'website_ready_text_lookalike', 'channel': 'sms', 'text': DEAN_OPEN})
check('A8-HI allow: the same opening under another name (a hand-made look-alike) IS still flagged', 'A8-HI' in rules(f, 'SHOULD'), f)
r, f = judge({'id': 'signin_text', 'channel': 'sms', 'text': DEAN_OPEN})
check('A8-HI allow: signin_text with that opening IS still flagged (the allow is one message, not one wording)', 'A8-HI' in rules(f, 'SHOULD'), f)
r, f = judge({'id': 'website_ready_text', 'channel': 'sms', 'text': "Your account for Lunatic Hotel & Motel is ready. Sign in any time at venueplay.com.au/app."})
check('A8-HI allow: website_ready_text with any other opening IS still flagged', 'A8-HI' in rules(f, 'SHOULD'), f)
r, f = judge({'id': 'website_ready_text', 'channel': 'sms', 'text': "Welcome to venueplay! Your account for  is ready. Sign in any time."})
check('A8-HI allow: Dean\'s opening with no venue name in it IS still flagged', 'A8-HI' in rules(f, 'SHOULD'), f)
r, f = judge({'id': 'website_ready_text', 'channel': 'email', 'text': DEAN_OPEN + SIG % 'Harry'})
check('A8-HI allow: an EMAIL under that id with that opening IS still flagged (the allow is for the text only)', 'A8-HI' in rules(f, 'SHOULD'), f)
r, f = judge({'id': 'website_ready_text', 'channel': 'sms', 'text': DEAN_OPEN + ' Or call 07 5228 3667 and press 2.'})
check('A8-HI allow: every other rule still runs on website_ready_text (another help wording is still R4)', 'R4' in rules(f, 'SHOULD') and 'A8-HI' not in rules(f), f)
r, f = judge({'id': 'x', 'channel': 'email', 'text': 'Hi Nicole,\n\nIt is ready.' + SIG % 'Dean'})
check('A8-SIGN: Dean signing for Harry\'s venue is a MUST', 'A8-SIGN' in rules(f, 'MUST'), f)
r, f = judge({'id': 'x', 'channel': 'email', 'manager': 'Dean Tindale', 'text': 'Hi Nicole,\n\nIt is ready.' + SIG % 'Dean'})
check('A8-SIGN: Dean signing when Dean IS the manager passes', 'A8-SIGN' not in rules(f) and r == [], (r, f))
r, f = judge({'id': 'x', 'channel': 'email', 'text': 'Hi Nicole,\n\nOr call 07 5228 3667 and press 2.\n\n' + HELP + SIG % 'Harry'})
check('A8-HELP: the number twice in one email is a MUST (R4), the other wording a SHOULD', 'R4' in rules(f, 'MUST') and 'R4' in rules(f, 'SHOULD'), f)
r, f = judge({'id': 'x', 'channel': 'email', 'text': 'Hi Nicole,\n\nIt is ready.\n\n' + HELP + SIG % 'Harry'})
check('A8-HELP: the one help line once passes', f == [] and r == [], (r, f))
r, f = judge({'id': 'x', 'channel': 'email', 'manager': '', 'text': 'Hi Nicole,\n\nIt is ready.' + SIG % 'Harry'})
check('no account manager: a message signed by a person fails the standing check ("the venueplay team")', any('account manager' in x for x in r), r)
r, f = judge({'id': 'x', 'channel': 'email', 'manager': '', 'text': 'Hi Nicole,\n\nIt is ready.' + SIG % 'the venueplay team'})
check('no account manager: "the venueplay team" passes', r == [] and f == [], (r, f))
r, f = judge({'id': 'x', 'channel': 'email', 'text': 'Hi Nicole,\n\nSign in by 31 December to keep $2.50 a player.' + SIG % 'Harry', 'price_rule': 'offer'})
check('the offer date and price rules are the standing check\'s (31 December while January is in force: a reason)', any('31 December' in x for x in r), r)
v = a8.help_variants([{'id': 'a', 'text': 'Hi,\n\nNeed a hand? Call us on 07 5228 3667,\n\nMonday to Friday, 9am to 5pm (Brisbane time).'},
                      {'id': 'b', 'text': 'Hi,\n\nOr call 07 5228 3667 and press 2.'}])
check('help line wordings: the wrapped one line counts as THE ONE, the other as its own wording',
      v.get(HELP) == {'a'} and v.get('Or call 07 5228 3667 and press 2.') == {'b'} and len(v) == 2, v)

RL = 'Just reply here, or call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).'
r, f = judge({'id': 'x', 'channel': 'email', 'text': 'Hi Nicole,\n\nIt is ready.\n\nJust reply here, or call us on 07 5228 3667,\n\nMonday to Friday, 9am to 5pm (Brisbane time).' + SIG % 'Harry'})
check('A8-HELP (Tue 15 new-16): the welcome foot\'s reply line in an email, wrapped, once: no R4', 'R4' not in rules(f) and r == [], (r, f))
r, f = judge({'id': 'x', 'channel': 'sms', 'text': 'Hi Nicole, it is ready. ' + RL})
check('A8-HELP (Tue 15 new-16): the reply line in a text is still an R4 SHOULD', 'R4' in rules(f, 'SHOULD'), f)
v = a8.help_variants([{'id': 'a', 'text': 'Hi,\n\nJust reply here, or call us on 07 5228 3667,\n\nMonday to Friday, 9am to 5pm (Brisbane time).'},
                      {'id': 'b', 'text': 'Hi,\n\n' + HELP}])
check('help line wordings: the wrapped reply line counts as ONE wording (the whole line), beside THE ONE',
      v.get(RL) == {'a'} and v.get(HELP) == {'b'} and len(v) == 2, v)

print('2. THE MATRIX on this tree (4 Dec 2026)')
cl = a8.clocks(DAY)
check('three clocks: Brisbane 10:00, Sydney\'s and Perth\'s month-end moments', [c[0].split()[0] for c in cl] == ['Brisbane', 'Sydney', 'Perth']
      and cl[1][1].isoformat() == '2026-12-31T23:30:00+10:00' and cl[2][1].isoformat() == '2027-01-01T01:30:00+10:00', cl)
with tempfile.TemporaryDirectory() as td:
    js = os.path.join(td, 'a8.json')
    o = io.StringIO()
    with contextlib.redirect_stdout(o):
        rc = a8.main(['a8', '--date', '2026-12-04', '--json', js])
    d = json.load(open(js))
msgs = d['messages']
check('the run renders (exit 0 or 1, never 3: nothing failed to render)', rc in (0, 1) and d['errors'] == {}, (rc, d['errors']))
check('every clock rendered the Worker\'s messages', all(sum(1 for m in msgs if m['clock'] == c[0]) >= 40 for c in cl), [(c[0], sum(1 for m in msgs if m['clock'] == c[0])) for c in cl])
check('account manager present AND absent', {m['manager'] for m in msgs if m['where'] == 'Worker'} == {'present', 'absent'})
check('deal AND no deal', {'deal', 'no deal'} <= {m['deal'] for m in msgs})
check('venue-billed, group-billed and host-billed templates (7)', sorted({m['billing'] for m in msgs if m['id'].startswith('template:')}) == ['group-billed', 'host-billed', 'venue-billed']
      and sum(1 for m in msgs if m['id'].startswith('template:')) == 7)
check('the welcome, the sign-in text, the card reminders and the sign-in link email are all in the matrix',
      all(any(m['id'] == k for m in msgs) for k in ('hq_welcome', 'autopilot_welcome', 'website_welcome', 'signin_text', 'card_reminder_early_deal', 'signin_link_email')))
nm = [m for m in msgs if m['id'] == 'autopilot_welcome' and m['manager'] == 'absent']
check('a no-manager autopilot welcome is judged against "the venueplay team"', nm and all(not any('account manager is Harry' in r for r in m['standing_check']) for m in nm), nm[:1])
check('the help line wordings list is printed, with THE ONE marked', 'HELP LINE WORDINGS' in o.getvalue() and '<- THE ONE' in o.getvalue())
# A VENUE WITH NO ACCOUNT MANAGER (7 Dec 2026, audit A8-1/A8-2). The no-manager samples used to reach the Worker as a manager with
# an EMPTY name: the Worker read that as "not set" and signed by the setup's sender (Sarah), the judge wanted "the venueplay team",
# and 24 MUST rows a run were harness noise. Now the sample has no manager at all (null), and the message set up by another person
# is judged against that person, as vpaProspectVoice signs it. The four "_am" messages, both samples, every clock:
AM_IDS = ('card_reminder_early_am', 'signin_link_email_am', 'day3_hello_am', 'cancel_month_ends_note_am')
nam = [m for m in msgs if m['id'] in AM_IDS and m['manager'] == 'absent']
check('no-manager "_am" messages: all 4 x 2 samples x 3 clocks rendered, and not one has a standing-check MUST',
      len(nam) == 24 and all(m['standing_check'] == [] for m in nam), [(m['id'], m['sample'], m['standing_check']) for m in nam if m['standing_check']][:3])
check('...and each is signed by the setup\'s sender (Sarah), the person the Worker names when no manager is set',
      nam and all(re.search(r'Cheers,\nSarah\b', m['text']) for m in nam), [(m['id'], m['text'][m['text'].find('Cheers'):][:40]) for m in nam][:2])
check('the run as a whole: no MUST row left for a no-manager sample', not [m for m in msgs if m['manager'] == 'absent' and m['verdict'] == 'MUST'],
      [(m['id'], m['sample']) for m in msgs if m['manager'] == 'absent' and m['verdict'] == 'MUST'][:5])
# A GENUINELY WRONG SIGNER STILL GOES RED: the same Worker messages, re-judged with the person changed. Rendered once more, at the
# first clock, to get each message as the judge sees it (its manager and From line, which the JSON leaves out).
offer1, raw, errs1 = a8.render_worker(ROOT, cl[0][1], a8.samples())
offer1 = dict(offer1 or {}, rate='$2.50', standard='$3.00')
ram = [m for m in raw if m['id'] in AM_IDS and m['manager_variant'] == 'absent']
check('the re-render has the 8 no-manager "_am" messages, each judged against Sarah James and From "Sarah at venueplay"',
      len(ram) == 8 and all(m.get('manager') == 'Sarah James' and re.match(r'Sarah at venueplay <', m.get('from') or '') for m in ram),
      [(m['id'], m.get('manager'), m.get('from')) for m in ram][:3])


def rejudge(m, **kw):
    x = dict(m, **kw)
    return a8.judge_all(x, offer1, cl[0][1].date())[0]


for m in ram[:4]:
    harry = re.sub(r'(Cheers,\n)Sarah(?: James)?', r'\1Harry', m['text'], count=1)
    check('%s, no manager: signed by Harry (not the person who set it up) is a MUST' % m['id'],
          harry != m['text'] and any('signed "Harry' in r for r in rejudge(m, text=harry)), rejudge(m, text=harry))
    team = re.sub(r'(Cheers,\n)Sarah(?: James)?\n(?:the venueplay team|venueplay)\n', r'\1the venueplay team\n', m['text'], count=1)
    check('%s, no manager: signed only "the venueplay team" (the old expectation) is a MUST' % m['id'],
          team != m['text'] and any('signed "the venueplay team' in r for r in rejudge(m, text=team)), rejudge(m, text=team))
    check('%s, no manager: From "Harry at venueplay" is a MUST' % m['id'],
          any(r.startswith('From "Harry at venueplay') for r in rejudge(m, **{'from': 'Harry at venueplay <hello@send.venueplay.com.au>'})))
    check('%s, no manager: unchanged, it passes the standing check' % m['id'], rejudge(m) == [], rejudge(m))
# A FAILED MANAGER READ (main 1174, row 733, trial-merge-5e, 7 Dec 2026; review S1 of trial-merge-5d): the manager cannot be read at
# send time, so vpaProspectVoice is plain "venueplay" for EVERY sample, never the setup's sender. The Mac's day-3 words keep the
# sign-off they carry (no manager: the setup's sender, Sarah); the Worker's own sign-in link email is signed "the venueplay team".
nfr = [m for m in msgs if m['id'] == 'day3_hello_am_failed_read' and m['manager'] == 'absent']
check('no-manager failed-read day-3 rows: all 2 samples x 3 clocks, signed Sarah (the Mac\'s words), not one standing-check reason',
      len(nfr) == 6 and all(m['standing_check'] == [] and re.search(r'Cheers,\nSarah\b', m['text']) for m in nfr),
      [(m['sample'], m['clock'], m['standing_check'], m['text'][m['text'].find('Cheers'):][:30]) for m in nfr])
rfr = [m for m in raw if m['id'] == 'day3_hello_am_failed_read']
check('...and on the re-render every failed-read day-3 email (with and without a manager) comes From plain "venueplay", never "<name> at venueplay"',
      len(rfr) == 4 and {m['manager_variant'] for m in rfr} == {'present', 'absent'} and all(m.get('manager_read') == 'failed' and re.match(r'venueplay <', m.get('from') or '') for m in rfr),
      [(m['manager_variant'], m.get('from')) for m in rfr])
wfr = [m for m in msgs if m['id'] == 'signin_link_email_failed_read']
rwf = [m for m in raw if m['id'] == 'signin_link_email_failed_read']
check('the Worker\'s own sign-in link email on a failed read: 4 samples x 3 clocks, signed "the venueplay team" only, no standing-check reason, From plain',
      len(wfr) == 12 and all(m['standing_check'] == [] and re.search(r'Cheers,\nthe venueplay team\n', m['text']) for m in wfr)
      and len(rwf) == 4 and all(re.match(r'venueplay <', m.get('from') or '') for m in rwf),
      ([(m['sample'], m['standing_check']) for m in wfr if m['standing_check']][:3], [m.get('from') for m in rwf]))
nf0 = [m for m in rfr if m['manager_variant'] == 'absent'][:1]
check('...and a no-manager failed-read email From "Sarah at venueplay" (the 5d From, over her own sign-off) is now a MUST (main 1174)',
      nf0 and any(r.startswith('From "Sarah at venueplay') and 'must be plain' in r for r in rejudge(nf0[0], **{'from': 'Sarah at venueplay <hello@send.venueplay.com.au>'})),
      nf0 and rejudge(nf0[0], **{'from': 'Sarah at venueplay <hello@send.venueplay.com.au>'}))
pam = [m for m in raw if m['id'] in AM_IDS and m['manager_variant'] == 'present']
check('with a manager the "_am" messages are still judged against the sample\'s manager (Harry or Kayla), not the setup\'s sender',
      len(pam) == 8 and all(m.get('manager') in ('Harry Finch', 'Kayla Prentice') for m in pam), [(m['id'], m.get('manager')) for m in pam][:3])
check('the table names each message\'s verdict', all(m['verdict'] in ('MUST', 'SHOULD', 'PASS') for m in msgs))
wr = [m for m in msgs if m['id'] == 'website_ready_text']
check('A8-HI allow on the real render: all 12 website_ready_text rows (4 samples x 3 clocks) open with Dean\'s words and none has A8-HI',
      len(wr) == 12 and all(m['text'].startswith('Welcome to venueplay! Your account for ') and not any(f['rule'] == 'A8-HI' for f in m['findings']) for m in wr),
      [(m['sample'], [f['rule'] for f in m['findings']]) for m in wr])
check('...and the other rules still judge it (each row still carries its R4 help-line finding)', wr and all(any(f['rule'] == 'R4' for f in m['findings']) for m in wr))

print('3. WHAT IS NOT RENDERED')
nr, tpl = a8.senders_not_rendered(ROOT)
check('the Worker\'s invoice and payment-failed emails are NAMED as not rendered', 'vpaFireInvoiceEmail' in nr and 'vpaFirePaymentFailedEmail' in nr, nr)
check('a rendered sender is not in that list', 'vpaFireProspectWelcome' not in nr and 'vpaSendSigninLink' not in nr, nr)
check('the template-only senders are listed apart', 'vpaFireWelcome' in tpl and 'vhsAccountReady' in tpl, tpl)
with tempfile.TemporaryDirectory() as td:
    os.makedirs(os.path.join(td, 'venueplay-backend', 'worker'))
    open(os.path.join(td, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), 'w').write(
        "async function vpaRenderProspectReminder(env, o) {\n  if (env.REMINDER_WORDS_V2) return 1;\n  return env.SITE_URL;\n}\n"
        "async function vpaBrandNewSender(env) {\n  await vpaSendEmail(env, 'a', 'b', 'c');\n}\n")
    nr2, _ = a8.senders_not_rendered(td)
    sw = a8.switches_read(td)
check('a NEW sender in a Worker shows up as not rendered on its own', nr2 == ['vpaBrandNewSender'], nr2)
check('a switch a rendered function reads is listed', sw.get('vpaRenderProspectReminder') == ['REMINDER_WORDS_V2', 'SITE_URL'], sw)
check('a rendered function missing from the Worker is said (None), never skipped', sw.get('vpaSendSigninLink') is None, sw)

print('4. THE COMMAND LINE')
for args in (['-h'], ['--help'], ['--bogus'], ['--date'], ['--tree']):
    o = io.StringIO()
    with contextlib.redirect_stdout(o):
        rc = a8.main(['a8'] + args)
    check('%s: usage, exit 2, nothing rendered' % ' '.join(args), rc == 2 and 'AUDIT A8: THE MESSAGE VARIANTS CHECK' in o.getvalue()
          and 'AUDIT A8 MESSAGE VARIANTS\n' not in o.getvalue(), (rc, o.getvalue()[:80]))

with tempfile.TemporaryDirectory() as td:
    o = io.StringIO()
    with contextlib.redirect_stdout(o):
        rc = a8.main(['a8', '--tree', td, '--date', '2026-12-04'])
check('a tree with no Worker: exit 3 (could not render is never a pass)', rc == 3 and 'NOT RENDERED' in o.getvalue(), (rc, o.getvalue()[-200:]))
ROW_MUST = ({'id': 'x', 'channel': 'email', 'text': ''}, ['a reason'], [])
ROW_PASS = ({'id': 'y', 'channel': 'email', 'text': ''}, [], [])
ROW_SHOULD = ({'id': 'z', 'channel': 'email', 'text': ''}, [], [{'rule': 'R6', 'severity': 'SHOULD', 'why': 'w', 'snippet': 's'}])
with contextlib.redirect_stdout(io.StringIO()):
    r1 = a8.report([ROW_PASS, ROW_MUST], {}, {}, [], [], {}, None, None)
    r0 = a8.report([ROW_PASS, ROW_SHOULD], {}, {}, [], [], {}, None, None)
    r3 = a8.report([ROW_PASS], {'x': 'could not'}, {}, [], [], {}, None, None)
check('exit 1 on a MUST; 0 with only SHOULDs; 3 when something was not rendered', (r1, r0, r3) == (1, 0, 3), (r1, r0, r3))
o = io.StringIO()
with contextlib.redirect_stdout(o):
    rc = a8.main(['a8', '--date', '4 Dec'])
check('--date 4 Dec: exit 2 with the date form, nothing rendered', rc == 2 and 'YYYY-MM-DD' in o.getvalue() and 'AUDIT A8 MESSAGE VARIANTS\n' not in o.getvalue(), o.getvalue())

print('\n%d checks: %d passed, %d failed' % (ran, ran - bad, bad))
# 5 Dec 2026: the line above is not one the ONE pass judge reads (tools/passwording.py), so prove-checks called this suite red
# even unbroken and every A8 row was "proven" whatever it broke. The house line, last, only on a clean run.
if not bad:
    print('ALL %d CHECKS PASSED' % ran)
sys.exit(1 if bad else 0)
