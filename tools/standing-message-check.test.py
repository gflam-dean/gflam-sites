#!/usr/bin/env python3
"""tools/standing-message-check.py, proven (INBOX 1051 and 1052, 3 Dec 2026).

Two halves:
  1. THE RULES, on hand-made messages: each rule is handed a message that breaks it and one that keeps it, so a rule that
     stops firing goes red here (an offer date that is not the offer in force, a price outside Dean's rules, the wrong
     signer, a welcome text with no junk line, 3 SMS parts, UCS-2, each house lint), plus the command line (anything it
     does not know, -h and --help included, runs nothing).
  2. THIS TREE'S OWN WORKER, rendered under jsc on fixed dates (3 Dec 2026, the day Dean found the 31 December welcome, and
     15 Jan 2027) and on today's clock: every automatic Worker message must PASS. The HQ set-up welcome and the website
     self sign-up welcome said "Sign in by 31 December" while the offer in force was January (INBOX 1050): on a tree
     without that fix these checks are RED by design. A fake Mac folder proves the Mac half (child process, junk line,
     account manager signer) without the real Mac files, which are not in the repo.
No network (jsc has none; the Mac half refuses every socket), no database, nothing sent, nothing written outside a temp dir.

Run: python3 tools/standing-message-check.test.py
"""
import datetime, importlib.util, io, json, os, sys, tempfile, contextlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('standing_message_check', os.path.join(ROOT, 'tools', 'standing-message-check.py'))
smc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smc)

bad = 0
ran = 0


def check(name, cond, detail=''):
    global bad, ran
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (('   ' + str(detail)[:600]) if (detail and not cond) else ''))
    if not cond:
        bad += 1


JAN = {'code': 'OFFER-JAN-2027', 'day': '31 January', 'source': 'test', 'rate': '$2.50', 'standard': '$3.00'}
SIG = '\n\nCheers,\n%s\nvenueplay.com.au\n'


def J(m, offer=JAN):
    return smc.judge(m, offer)


def reasons(m, offer=JAN):
    return J(m, offer)[1]


print('1. THE RULES')
# (a) the offer date
w = {'id': 'hq_welcome', 'channel': 'email', 'price_rule': 'offer', 'signer_rule': 'met_or_team', 'met': '',
     'text': 'Hi Nicole,\n\nSign in by 31 December to keep $2.50 a player a month.\n\nYour plan is set to 10 players, so that\'s $25.00 a month.' + SIG % 'the venueplay team'}
r = reasons(w)
check('a welcome saying "Sign in by 31 December" while January is in force: FAIL "offer date 31 December but the offer in force is 31 January"',
      r == ['offer date 31 December but the offer in force is 31 January (OFFER-JAN-2027)'], r)
check('the same welcome saying 31 January: PASS (and $2.50 / $25.00 are allowed beside the right date)', reasons(dict(w, text=w['text'].replace('31 December', '31 January'))) == [],
      reasons(dict(w, text=w['text'].replace('31 December', '31 January'))))
check('"before 31 December" and "the December offer" are read as offer dates too',
      len(reasons(dict(w, text='Start your first month before 31 December. While the December offer runs.' + SIG % 'the venueplay team'))) == 2,
      reasons(dict(w, text='Start your first month before 31 December. While the December offer runs.' + SIG % 'the venueplay team')))
check('no offer in force at all: an offer date is a FAIL', reasons(dict(w, text=w['text'].replace('31 December', '31 January')), {'code': None, 'day': ''}) != [], '')
check('a first month end date ("ends on Wed 9 December") is NOT an offer date', J({'id': 'x', 'channel': 'email', 'signer_rule': 'skip',
      'text': 'Your first month at Lunatic ends on Wed 9 December.'})[0]['offer_dates'] == [], '')
# (c) price
r = reasons({'id': 'process_day3_email', 'channel': 'email', 'signer_rule': 'skip', 'text': 'Hi, it is $3.00 a player.'})
check('a price in a message with no price rule: FAIL', r == ["price $3.00 where Dean's rules allow no price"], r)
r = reasons({'id': 'hq_welcome', 'channel': 'email', 'price_rule': 'offer', 'signer_rule': 'skip', 'text': 'Keep $2.50 a player.'})
check('the offer rate in a welcome with NO date beside it: FAIL', r == ['price $2.50 with no offer in force date beside it', "price $2.50 where Dean's rules allow $3.00, $30.00"], r)
r = reasons({'id': 'hq_welcome', 'channel': 'email', 'price_rule': 'offer', 'signer_rule': 'skip', 'text': 'It is $3.00 a player, so $30.00 a month for 10.'})
check('the standard rate and its plan total in a welcome: PASS', r == [], r)
r = reasons({'id': 'hq_welcome', 'channel': 'email', 'price_rule': 'offer', 'signer_rule': 'skip', 'text': 'Sign in by 31 January to keep $1.99 a player.'})
check('a price that is not one of ours, beside the right date: FAIL', r == ["price $1.99 where Dean's rules allow $2.50, $25.00, $3.00, $30.00"], r)
deal = {'id': 'process_save3_email', 'channel': 'email', 'price_rule': 'deal', 'deal': {'rate': '$2.50', 'standard': '$3.00'}, 'signer_rule': 'skip',
        'text': 'You started in time for $2.50 a player; it is $3.00 a player after that.'}
check('a deal venue\'s save3 with its own deal and standard rate: PASS', reasons(deal) == [], reasons(deal))
check('the same words for a venue on NO deal: FAIL (memory dont-touch-a-price)', len(reasons(dict(deal, price_rule='none', deal=None))) == 1, reasons(dict(deal, price_rule='none', deal=None)))
# (b) signer
am = {'id': 'process_day3_hello', 'channel': 'email', 'signer_rule': 'account_manager', 'manager': 'Dean Tindale', 'text': 'Hi Nicole,' + SIG % 'the venueplay team'}
r = reasons(am)
check('a day-3 hello@ email signed "the venueplay team" when Dean is the account manager: FAIL (D1)', r == ['signed "the venueplay team" but the account manager is Dean Tindale'], r)
check('signed "Dean Tindale / venueplay": PASS', reasons(dict(am, text='Hi Nicole,' + SIG % 'Dean Tindale\nvenueplay')) == [], reasons(dict(am, text='Hi Nicole,' + SIG % 'Dean Tindale\nvenueplay')))
check('no account manager set: "the venueplay team" is right', reasons(dict(am, manager='')) == [], reasons(dict(am, manager='')))
check('signed by Harry when Kayla is the manager: FAIL', reasons(dict(am, manager='Kayla Prentice', text='Hi,' + SIG % 'Harry Finch\nvenueplay')) != [], '')
met = {'id': 'autopilot_welcome', 'channel': 'email', 'signer_rule': 'met_or_team', 'met': 'Harry', 'text': 'Hi,' + SIG % 'Harry\nthe venueplay team'}
check('a welcome signed by the person they met ("Harry / the venueplay team"): PASS', reasons(met) == [], reasons(met))
check('the same welcome signed only "the venueplay team" when they met Harry: FAIL', reasons(dict(met, text='Hi,' + SIG % 'the venueplay team')) != [], '')
check('a welcome signed "Dean": FAIL (the welcome is never Dean, D1)', any('never Dean' in x for x in reasons(dict(met, met='', text='Hi,' + SIG % 'Dean\nthe venueplay team'))),
      reasons(dict(met, met='', text='Hi,' + SIG % 'Dean\nthe venueplay team')))
check('an email with no "Cheers," sign-off at all: FAIL', reasons(dict(met, text='Hi, no sign-off here.')) == ['no sign-off ("Cheers," then a name)'], reasons(dict(met, text='Hi, no sign-off here.')))
check('a text that names Harry: FAIL (texts name nobody)', reasons({'id': 't', 'channel': 'sms', 'text': 'venueplay: Hi Nicole, it\'s Harry. Opt out: {stop}'}) == ['a sms that names Harry (texts name nobody)'],
      reasons({'id': 't', 'channel': 'sms', 'text': 'venueplay: Hi Nicole, it\'s Harry. Opt out: {stop}'}))
# (d) junk line and parts
WEL = ('venueplay: Hi Seed, your venueplay account for SEED Process One is ready. Tap to sign in, no password needed: {link} '
       'Need help? Call 07 5228 3667. Opt out: {stop}')
r = reasons({'id': 'mac_welcome_text', 'channel': 'sms', 'with_email': True, 'text': WEL})
check('the 3 Dec SEED welcome text (no junk line): FAIL "goes with an email but has no ..."', r == ['goes with an email but has no "We\'ve emailed it too, check junk."'], r)
NEW = WEL.replace('{link} Need', "{link} We've emailed it too, check junk. Need")
check('with Dean\'s line: PASS, 2 parts', reasons({'id': 'mac_welcome_text', 'channel': 'sms', 'with_email': True, 'text': NEW}) == []
      and J({'id': 'm', 'channel': 'sms', 'with_email': True, 'text': NEW})[0]['sms'].startswith('2 GSM-7'), J({'id': 'm', 'channel': 'sms', 'with_email': True, 'text': NEW}))
check('the website ready text\'s approved "We\'ve emailed your login too, check junk." counts', reasons({'id': 'w', 'channel': 'sms', 'with_email': True,
      'text': "Welcome to venueplay! Your account for X is ready. We've emailed your login too, check junk."}) == [], '')
check('a text with no email beside it needs no junk line', reasons({'id': 'w', 'channel': 'sms', 'with_email': False, 'text': 'venueplay: Hi. Opt out: {stop}'}) == [], '')
long_ = NEW.replace('SEED Process One', 'The Grand Royal Exchange Hotel and Riverside Bistro Brisbane')
r = reasons({'id': 'm', 'channel': 'sms', 'with_email': True, 'text': long_})
check('a 60-character venue in the same text: FAIL "3 SMS parts"', len(r) == 1 and r[0].startswith('3 SMS parts (GSM-7'), r)
check('a text over 2 parts with parts_rule off is shown, not failed', reasons({'id': 'c', 'channel': 'sms', 'parts_rule': False, 'text': long_}) == []
      and 'NOTE: over 2 parts' in J({'id': 'c', 'channel': 'sms', 'parts_rule': False, 'text': long_})[0]['sms'], '')
check('segments: 160 GSM = 1, 161 = 2, 306 = 2, 307 = 3', [smc.segments('a' * n)[0] for n in (160, 161, 306, 307)] == [1, 2, 2, 3], [smc.segments('a' * n) for n in (160, 161, 306, 307)])
check('segments: a curly apostrophe makes it UCS-2 (70 / 67 a part)', smc.segments('\u2019' + 'a' * 69) == (1, 'UCS-2') and smc.segments('\u2019' + 'a' * 70) == (2, 'UCS-2'), '')
check('segments: an extension character counts twice', smc.segments('{' * 80) == (1, 'GSM-7') and smc.segments('{' * 81)[0] == 2, '')
check('the opt-out and sign-in links are judged at their real length', len(smc.fill_sms('{link} {stop}')) == len(smc.LINK_SAMPLE) + 1 + len(smc.STOP_SAMPLE)
      and len(smc.STOP_SAMPLE) == 74 and len(smc.LINK_SAMPLE) == 36, smc.fill_sms('{link} {stop}'))
# (e) house lints
base = {'id': 'x', 'channel': 'page', 'text': 'All good, venueplay.'}
check('a clean page: PASS', reasons(base) == [], reasons(base))
for words, want in (('A long \u2014 dash.', 'a long dash'), ('Welcome to VenuePlay.', '"VenuePlay", not "venueplay"'), ('From Gflam.', '"Gflam" in a venue message'),
                    ('See venueplay-api.dean-tindale.workers.dev/x', 'a .dev link'), ('Call 0412 345 678.', 'the phone number 0412 345 678 (only 07 5228 3667)'),
                    ('Call 1300 123 456.', 'the phone number 1300 123 456 (only 07 5228 3667)'),
                    ('This link lasts 90 days.', '"90" (no 90-day line)'), ('Your link expires soon.', '"expires" words in a link message'),
                    ('Add them to your roster.', '"roster"'), ('Hi {first},', 'unfilled {first}'), ('Hi {{greeting}}', 'unfilled {{greeting}}')):
    r = reasons(dict(base, text=words))
    check('lint: %s' % want, want in r, r)
check('the support line 07 5228 3667 is fine; the venue\'s own login mobile is fine where the message tells them their login',
      reasons(dict(base, text='Call 07 5228 3667. Your login is 0412 345 678.', own_mobile='0412 345 678')) == [], reasons(dict(base, text='Call 07 5228 3667. Your login is 0412 345 678.', own_mobile='0412 345 678')))
check('day 27\'s approved "expires in 3 days" is allowed only where marked', reasons(dict(base, text='Your trial expires in 3 days.', expiry_ok=True)) == []
      and reasons(dict(base, text='Your trial expires in 3 days.')) != [], '')
# the command line
for argv in (['--help'], ['-h'], ['--go'], ['--date'], ['--tree']):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = smc.main(['standing-message-check.py'] + argv)
    check('%s: prints the usage, runs nothing, exit 2' % ' '.join(argv), code == 2 and 'THE STANDING MESSAGE CHECK' in buf.getvalue() and 'offer in force:' not in buf.getvalue(), (code, buf.getvalue()[:200]))
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    code = smc.main(['x', '--date', '3 Dec'])
check('a --date it cannot read: exit 2, nothing run', code == 2 and 'offer in force:' not in buf.getvalue(), (code, buf.getvalue()))
check('--date YYYY-MM-DD is 10:00 that day in Brisbane', smc.parse_when('2026-12-03') == datetime.datetime(2026, 12, 3, 10, 0, tzinfo=smc.BNE), smc.parse_when('2026-12-03'))


print('2. THIS TREE\'S WORKER, RENDERED')
WANT_IDS = {'hq_welcome', 'autopilot_welcome', 'website_welcome', 'website_ready_email', 'website_ready_text', 'signin_text', 'card_reminder_early',
            'card_reminder_early_deal', 'card_reminder_last', 'card_reminder_last_deal', 'card_reminder_final', 'card_reminder_final_deal',
            'card_reminder_text_early', 'card_reminder_text_last', 'card_reminder_text_final', 'cancel_page', 'cancel_done'}


def run_on(when, tree=ROOT, extra=(), mac=None):
    out = os.path.join(TMP, 'r.json')
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = smc.run(tree, mac, when, list(extra), out)
    return code, json.load(open(out)), buf.getvalue()


TMP = tempfile.mkdtemp(prefix='smc-test-')
for label, when in (('Thu 3 Dec 2026 (the day Dean found the 31 December welcome)', smc.parse_when('2026-12-03')),
                    ('Fri 15 Jan 2027', smc.parse_when('2027-01-15')), ('today', smc.parse_when(None))):
    code, d, text = run_on(when)
    ids = set(m['id'] for m in d['messages'])
    check('%s: every automatic Worker message rendered (17 kinds x 2 samples), nothing NOT RENDERED' % label,
          ids == WANT_IDS and len(d['messages']) == 2 * len(WANT_IDS) and not d['errors'], (sorted(WANT_IDS ^ ids), d['errors']))
    fails = ['%s|%s: %s' % (m['id'], m['sample'], '; '.join(m['reasons'])) for m in d['messages'] if m['reasons']]
    check('%s: EVERY Worker message PASSES Dean\'s rules (offer in force %s, %s)' % (label, d['offer'].get('code'), d['offer'].get('source')), not fails and code == 0, fails)
    if label.startswith('Thu'):
        check('3 Dec 2026: the offer in force is OFFER-JAN-2027, "31 January"', d['offer'].get('code') == 'OFFER-JAN-2027' and d['offer'].get('day') == '31 January', d['offer'])
        hq = [m for m in d['messages'] if m['id'] == 'hq_welcome']
        check('3 Dec 2026: the HQ set-up welcome names exactly the offer in force (31 January) and its price', all(m['found']['offer_dates'] == ['31 January'] and '$2.50' in m['found']['prices'] for m in hq),
              [(m['found'], m['reasons']) for m in hq])
        check('3 Dec 2026: the table says where the offer in force came from', 'offer in force: OFFER-JAN-2027, sign in by 31 January' in text, text[:300])

# the offer in force comes from the Worker once it has one (INBOX 1050): a copy of this Worker with a fake vpaOfferInForce
fake = os.path.join(TMP, 'tree')
os.makedirs(os.path.join(fake, 'venueplay-backend', 'worker'))
os.makedirs(os.path.join(fake, 'venueplay', 'app'))
os.symlink(os.path.join(ROOT, 'venueplay', 'emails'), os.path.join(fake, 'venueplay', 'emails'))
open(os.path.join(fake, 'venueplay', 'app', 'vp-offer.js'), 'w').write(open(os.path.join(ROOT, 'venueplay', 'app', 'vp-offer.js')).read())
open(os.path.join(fake, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), 'w').write(
    open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')).read()
    + '\nfunction vpaOfferInForce(env, nowMs) { return { code: "OFFER-FEB-2027" }; }\n')
code, d, text = run_on(smc.parse_when('2026-12-03'), tree=fake)
check('a Worker with vpaOfferInForce: the check takes the offer in force from it (OFFER-FEB-2027, 28 February) and says so',
      d['offer'].get('code') == 'OFFER-FEB-2027' and d['offer'].get('day') == '28 February' and 'Worker vpaOfferInForce' in d['offer'].get('source', ''), d['offer'])
au = [m for m in d['messages'] if m['id'] == 'autopilot_welcome']
check('...and the HQ welcome, which does not name 28 February, is RED against it', au and all(m['reasons'] and '28 February' not in m['found']['offer_dates'] for m in [x for x in d['messages'] if x['id'] == 'hq_welcome']),
      [m['reasons'] for m in d['messages'] if m['id'] == 'hq_welcome'])

# and WITHOUT one: vp-offer.js forDate(now) + SERVES decides (a bare Worker that defines nothing else, so only the offer is read)
bare = os.path.join(TMP, 'bare')
os.makedirs(os.path.join(bare, 'venueplay-backend', 'worker'))
os.makedirs(os.path.join(bare, 'venueplay', 'app'))
open(os.path.join(bare, 'venueplay', 'app', 'vp-offer.js'), 'w').write(open(os.path.join(ROOT, 'venueplay', 'app', 'vp-offer.js')).read())
open(os.path.join(bare, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), 'w').write('var nothing_here = 1;\n')
code, d, text = run_on(smc.parse_when('2026-12-03'), tree=bare)
check('a Worker with no offer in force of its own: vp-offer.js decides, and on 3 Dec 2026 its SERVES map makes December the JANUARY offer',
      d['offer'].get('code') == 'OFFER-JAN-2027' and 'vp-offer.js' in d['offer'].get('source', '') and code == 3, (d['offer'], code))

# extra messages (the day 30 / day 60 words): a list file
xf = os.path.join(TMP, 'x.json')
json.dump({'messages': [{'id': 'process_day30_text', 'channel': 'sms', 'with_email': True, 'text': "venueplay: Hi Nicole, just a reminder you haven't signed in yet. Your sign-in link: {link} We've emailed it too, check junk. Need help? Call 07 5228 3667. Opt out: {stop}"},
                        {'id': 'process_day60_text', 'channel': 'sms', 'with_email': True, 'text': "venueplay: Hi Nicole, just a reminder you haven't signed in yet. Your sign-in link: {link} Need help? Call 07 5228 3667. Opt out: {stop}"}]}, open(xf, 'w'))
code, d, text = run_on(smc.parse_when('2026-12-03'), extra=[xf])
x = {m['id']: m['reasons'] for m in d['messages'] if m['id'].startswith('process_day')}
check('--messages: an added day 30 text with the junk line PASSES, a day 60 one without it FAILS, and the run exits 1',
      x.get('process_day30_text') == [] and x.get('process_day60_text') == ['goes with an email but has no "We\'ve emailed it too, check junk."'] and code == 1, (x, code))

# the Mac half, on a fake Mac folder (the real files are not in the repo): the child process, its rules, and a broken file
mac = os.path.join(TMP, 'mac')
os.makedirs(os.path.join(mac, 'prospects'))
open(os.path.join(mac, 'prospect_nudge.py'), 'w').write('''
def sms_text(p, kind='day3'):
    if kind == 'signup':
        return ("venueplay: Hi Nicole, your venueplay account for X is ready. Tap to sign in, no password needed: {link} "
                "We've emailed it too, check junk. Need help? Call 07 5228 3667. Opt out: " + p['stop_url'].replace('https://', ''))
    return "venueplay: Hi Nicole, we noticed you haven't logged in yet. {link} Need help? Call 07 5228 3667. Opt out: {stop}"
''')
open(os.path.join(mac, 'prospect_process.py'), 'w').write('''
STEPS = ('day3',)
TEAM = 'the venueplay team'
THREAD_LINK = '[sign-in link]'
def old_off(root):
    return {'day3', 'day27'}
def words(step, row, q, now, mgr, standard, stop):
    sig = [mgr[0]] if mgr[0] == TEAM else [mgr[0], 'venueplay']
    return None, 'Hi Nicole,\\n\\nHere is your link.\\n\\n[sign-in link]\\n\\nCall 07 5228 3667.\\n\\nCheers,\\n' + '\\n'.join(sig) + '\\nvenueplay.com.au\\n', \\
        "venueplay: Hi Nicole, here is your link. {link} We've emailed it too, check junk. Need help? Call 07 5228 3667. Opt out: {stop}"
def hello_words(step, row, q, now, mgr, standard):
    if mgr[1] == 'Dean':
        mgr = (TEAM, TEAM)
    return 'Your venueplay sign-in link', words(step, row, q, now, mgr, standard, '')[1].replace('\\n\\n[sign-in link]', '')
''')
open(os.path.join(mac, 'prospect-autopilot.py'), 'w').write('''
def log(*a, **k):
    pass
def draft_reply(p, offer, n, reply_at=None):
    import socket as so_
    reached = '' if so_.socket.connect.__name__ == 'refuse' and so_.getaddrinfo.__name__ == 'refuse' else 'NETWORK NOT REFUSED'
    name = {'harry': 'Harry Finch', 'dean': 'Dean Tindale'}[p['mailbox'].split('@')[0]]
    return 'Hi Nicole,\\n\\nHere is your link: [sign-in link] ' + reached + '\\n\\nCheers,\\n' + name + '\\nvenueplay\\nvenueplay.com.au\\n'
def now_bne():
    return None
def _offer_open(code):
    return False
def offer_code_from_thread(items):
    return 'OFFER-DEC-2026'
def offer_now(code=None):
    return {'code': code or 'OFFER-JAN-2027'}
''')
code, d, text = run_on(smc.parse_when('2026-12-03'), mac=mac)
mm = {(m['id'], m['sample']): m for m in d['messages'] if m.get('where') == 'Mac'}
check('Mac half: the welcome text, process day3 email / text / hello@ and the Instantly reply all rendered by the child process',
      ('mac_welcome_text', 'typical') in mm and ('process_day3_hello|Dean', 'worst') in mm and ('instantly_reply|Harry', 'typical') in mm and not d['errors'], (sorted(mm)[:8], d['errors']))
check('Mac half: old day 3 / day 27 texts are left out while the process switch has them off', not any(k[0].startswith('mac_old_') for k in mm), sorted(mm))
check('Mac half: the welcome text with Dean\'s junk line PASSES', mm[('mac_welcome_text', 'typical')]['reasons'] == [], mm[('mac_welcome_text', 'typical')]['reasons'])
check('Mac half: a day-3 hello@ email for Dean as manager signed "the venueplay team" FAILS (the D1 ruling)',
      mm[('process_day3_hello|Dean', 'typical')]['reasons'] == ['signed "the venueplay team" but the account manager is Dean Tindale'], mm[('process_day3_hello|Dean', 'typical')]['reasons'])
check('Mac half: the Instantly reply from Harry\'s mailbox is signed Harry Finch: PASS', mm[('instantly_reply|Harry', 'typical')]['reasons'] == [], mm[('instantly_reply|Harry', 'typical')]['reasons'])
check('Mac half: the child process refuses every connection and name lookup before it loads a Mac file', 'NETWORK NOT REFUSED' not in json.dumps(d['messages']), '')
check('Mac half: a set-up whose /offer-dec link still sends OFFER-DEC-2026 on 3 Dec FAILS (INBOX 1050); one that sends the offer in force PASSES',
      mm[('mac_setup_code|offer_dec_link', '-')]['reasons'] == ['the set-up sends OFFER-DEC-2026 but the offer in force is OFFER-JAN-2027 (31 January)']
      and mm[('mac_setup_code|no_link', '-')]['reasons'] == [], (mm.get(('mac_setup_code|offer_dec_link', '-')), mm.get(('mac_setup_code|no_link', '-'))))
check('a set-up code that ends AFTER the offer in force (OFFER-FEB-2027) PASSES; no code at all FAILS',
      reasons({'id': 's', 'channel': 'setup', 'code': 'OFFER-FEB-2027'}) == [] and reasons({'id': 's', 'channel': 'setup', 'code': None}) != [], '')
check('Mac half: any FAIL makes the run exit 1', code == 1, code)
open(os.path.join(mac, 'prospect_nudge.py'), 'w').write('def sms_text(p, kind):\n    raise RuntimeError("broken on purpose")\n')
code, d, text = run_on(smc.parse_when('2026-12-03'), mac=mac)
check('Mac half: a file that cannot render is NOT RENDERED by name, never a quiet pass', 'prospect_nudge' in d['errors'] and 'NOT RENDERED prospect_nudge' in text, (d['errors'], text[-300:]))

print('%d of %d checks passed' % (ran - bad, ran))
sys.exit(1 if bad else 0)
