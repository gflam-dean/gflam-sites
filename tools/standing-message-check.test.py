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
import datetime, importlib.util, io, json, os, re, sys, tempfile, contextlib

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
check('"lock it in by 31 December" and "our December offer" are offer dates too (review SHOULD a)',
      len(reasons(dict(w, text='While our December offer runs (lock it in by 31 December).' + SIG % 'the venueplay team'))) == 2,
      reasons(dict(w, text='While our December offer runs (lock it in by 31 December).' + SIG % 'the venueplay team')))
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
check('the account manager signing by first name ("Harry / the venueplay team") is the account manager', reasons(dict(am, manager='Harry Finch', text='Hi,' + SIG % 'Harry\nthe venueplay team')) == [], '')
check('Dean signing when DEAN is the account manager: PASS ("Dean / the venueplay team" on a welcome)', reasons(dict(am, id='hq_welcome', text='Hi,' + SIG % 'Dean\nthe venueplay team')) == [], '')
check('a welcome signed "the venueplay team" when Harry is the account manager: FAIL (review MUST 1)',
      reasons(dict(am, id='hq_welcome', manager='Harry Finch')) == ['signed "the venueplay team" but the account manager is Harry Finch'], reasons(dict(am, id='hq_welcome', manager='Harry Finch')))
# INBOX 1119 (3): the From line is the same voice as the sign-off
amf = dict(am, manager='Harry Finch', text='Hi,' + SIG % 'Harry\nthe venueplay team', **{'from': 'Harry at venueplay <hello@send.venueplay.com.au>'})
check('From "Harry at venueplay" and signed Harry, Harry the manager: PASS', reasons(amf) == [], reasons(amf))
r = reasons(dict(amf, **{'from': 'Kayla at venueplay <hello@send.venueplay.com.au>'}))
check('From "Kayla at venueplay" (who set it up) though Harry is the manager: FAIL "From ... but the account manager is Harry Finch"',
      r == ['From "Kayla at venueplay <hello@send.venueplay.com.au>" but the account manager is Harry Finch'], r)
r = reasons(dict(amf, manager='', text='Hi,' + SIG % 'the venueplay team', **{'from': 'venueplay <hello@send.venueplay.com.au>'}))
check('no manager (or Dean): plain "venueplay" From, signed the team: PASS', r == [], r)
r = reasons(dict(amf, manager='', text='Hi,' + SIG % 'the venueplay team', **{'from': 'Kayla at venueplay <hello@send.venueplay.com.au>'}))
check('no manager but From "Kayla at venueplay": FAIL', len(r) == 1 and r[0].startswith('From "Kayla at venueplay'), r)
# row new-13 (process-ready-5c N3): the From rule never skips silently. A Worker email (from_rule) with no From FAILS by name;
# a Mac message (no from_rule) has no From of its own and is still judged on its words only.
r = reasons(dict(amf, from_rule=True, **{'from': None}))
check('a Worker email with NO From: FAIL "no From line" (the From rule is never skipped silently)',
      r == ['no From line: a Worker email must hand its From over, or the From rule cannot be judged'], r)
r = reasons(dict(amf, from_rule=True, **{'from': '  '}))
check('a Worker email with a blank From: FAIL "no From line"', r == ['no From line: a Worker email must hand its From over, or the From rule cannot be judged'], r)
r = reasons(dict(amf, from_rule=True))
check('a Worker email with its From: PASS (the new rule adds nothing when the From is there)', r == [], r)
r = reasons(dict((k, v) for k, v in amf.items() if k != 'from'))
check('a Mac message (no from_rule) with no From: judged on its words only, PASS', r == [], r)
# Tue 15 new-01: a FAILED manager read (the Worker cannot know the manager): one person on the From line and the sign-off, or plain
# Main 1174 (row 733, 7 Dec 2026, trial-merge-5e): a failed read is now ALWAYS plain "venueplay" (vpaProspectVoice returns plain before
# the setup's sender is looked up), so any "<name> at venueplay" on a failed read is a FAIL of its own, even over that person's sign-off.
FR_PLAIN = 'on a failed manager read: it must be plain "venueplay" (main 1174)'
fr = dict(amf, manager_read='failed', text='Hi,' + SIG % 'Harry Finch\nvenueplay')
r = reasons(dict(fr, **{'from': 'Kayla at venueplay <hello@send.venueplay.com.au>'}))
check('failed read: From "Kayla at venueplay" over "Cheers, Harry Finch": FAIL "two people on one email" AND "must be plain" (main 1174)',
      r == ['From "Kayla at venueplay <hello@send.venueplay.com.au>" over a sign-off by Harry Finch: two people on one email',
            'From "Kayla at venueplay <hello@send.venueplay.com.au>" ' + FR_PLAIN], r)
r = reasons(dict(fr, **{'from': 'venueplay <hello@send.venueplay.com.au>'}))
check('failed read: plain "venueplay" over "Cheers, Harry Finch": PASS', r == [], r)
r = reasons(dict(fr, **{'from': 'Harry at venueplay <hello@send.venueplay.com.au>'}))
check('failed read: "Harry at venueplay" over "Cheers, Harry Finch": FAIL "must be plain" (was PASS before main 1174: the setup\'s sender is never named on a failed read)',
      r == ['From "Harry at venueplay <hello@send.venueplay.com.au>" ' + FR_PLAIN], r)
r = reasons(dict(fr, manager='', text='Hi,' + SIG % 'the venueplay team', **{'from': 'Kayla at venueplay <hello@send.venueplay.com.au>'}))
check('failed read: "Kayla at venueplay" over a sign-off by the team: FAIL "must be plain" only (the team names nobody, so not two people; was PASS before main 1174)',
      r == ['From "Kayla at venueplay <hello@send.venueplay.com.au>" ' + FR_PLAIN], r)
r = reasons(dict(fr, manager='', text='Hi,' + SIG % 'the venueplay team', **{'from': 'venueplay <hello@send.venueplay.com.au>'}))
check('failed read: plain "venueplay" over "Cheers, the venueplay team" (a Worker-written email on a failed read, main 1174): PASS', r == [], r)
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
check('the Worker card reminder texts (card_reminder_text_*) are judged at 2 parts: a hard FAIL, no parts_rule off for them (INBOX 1318, 22 Dec 2026)',
      not re.search(r"card_reminder_text_[^\n]*\n\s*m\['parts_rule'\]\s*=\s*False", open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'standing-message-check.py')).read()), '')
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
WANT_IDS = {'hq_welcome', 'hq_welcome_resend', 'autopilot_welcome', 'website_welcome', 'website_ready_email', 'website_ready_text', 'signin_text', 'card_reminder_early',
            'card_reminder_early_deal', 'card_reminder_last', 'card_reminder_last_deal', 'card_reminder_final', 'card_reminder_final_deal',
            'card_reminder_text_early', 'card_reminder_text_last', 'card_reminder_text_final', 'cancel_page', 'cancel_done',
            'signin_link_email', 'signin_link_email_older_code', 'day3_hello_as_sent', 'cancel_month_ends_note',
            # INBOX 1119 (3): set up by one person, account manager another (or Dean): the REAL vpaProspectVoice signs them
            'signin_link_email_am', 'day3_hello_am', 'signin_link_email_am_dean', 'card_reminder_early_am', 'cancel_month_ends_note_am',
            # Tue 15 new-01: the manager read FAILS at send time (the real vpaAmVenueChoice over a 503): From plain, never the setup's sender
            'day3_hello_am_failed_read',
            # Main 1174 (row 733, trial-merge-5e): the Worker's own sign-in link email on a failed read: plain From, signed the team
            'signin_link_email_failed_read',
            # trial-merge-5f (review of 733-plain (d)): a failed read where the manager also set it up (the Mac signs the old fallback person)
            'day3_hello_am_failed_read_same'}


def run_on(when, tree=ROOT, extra=(), mac=None, known=None):
    out = os.path.join(TMP, 'r.json')
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = smc.run(tree, mac, when, list(extra), out, known)
    return code, json.load(open(out)), buf.getvalue()


TMP = tempfile.mkdtemp(prefix='smc-test-')
for label, when in (('Thu 3 Dec 2026 (the day Dean found the 31 December welcome)', smc.parse_when('2026-12-03')),
                    ('Fri 15 Jan 2027', smc.parse_when('2027-01-15')), ('today', smc.parse_when(None))):
    code, d, text = run_on(when)
    wm = [m for m in d['messages'] if m.get('where') == 'Worker']
    ids = set(m['id'] for m in wm)
    check('%s: every automatic Worker message rendered (%d kinds x 2 samples), nothing NOT RENDERED' % (label, len(WANT_IDS)),
          ids == WANT_IDS and len(wm) == 2 * len(WANT_IDS) and not d['errors'], (sorted(WANT_IDS ^ ids), d['errors']))
    fails = ['%s|%s: %s' % (m['id'], m['sample'], '; '.join(m['reasons'])) for m in d['messages'] if m['reasons'] and not m.get('known_open')]
    check('%s: EVERY message PASSES Dean\'s rules, or is KNOWN-OPEN by name in tools/standing-check-known-open.json (offer in force %s, %s)'
          % (label, d['offer'].get('code'), d['offer'].get('source')), not fails and code == 0, fails)
    src = [m for m in d['messages'] if m['id'] == 'offer_in_force_sources']
    check('%s: the offer in force agrees everywhere this tree holds it (%s)' % (label, src and src[0]['found']['offer_dates']), len(src) == 1 and src[0]['reasons'] == [], src)
    if label.startswith('Thu'):
        amw = [m for m in wm if m.get('signer_rule') == 'account_manager']
        check('3 Dec 2026: every Worker email signed by the account manager is judged on its From (from_rule set, a From handed over: row new-13)',
              len(amw) >= 20 and all(m.get('from_rule') is True and (m.get('from') or '').strip() for m in amw),
              [(m['id'], m.get('from_rule'), m.get('from')) for m in amw if not (m.get('from_rule') is True and (m.get('from') or '').strip())] or len(amw))
        check('3 Dec 2026: the offer in force is OFFER-JAN-2027, "31 January"', d['offer'].get('code') == 'OFFER-JAN-2027' and d['offer'].get('day') == '31 January', d['offer'])
        hq = [m for m in d['messages'] if m['id'] == 'hq_welcome']
        check('3 Dec 2026: the HQ set-up welcome names exactly the offer in force (31 January) and its price', all(m['found']['offer_dates'] == ['31 January'] and '$2.50' in m['found']['prices'] for m in hq),
              [(m['found'], m['reasons']) for m in hq])
        hq_ = [m for m in d['messages'] if m['id'] in ('hq_welcome_resend', 'autopilot_welcome', 'signin_link_email', 'card_reminder_last', 'cancel_month_ends_note')]
        # INBOX 1118: the HQ setup's own welcome is for a venue it has just made (no account manager can be set yet): judged
        # against the account manager rule with NO manager ("the venueplay team"); hq_welcome_resend is the account manager case.
        check('3 Dec 2026: every prospect email is judged against the ACCOUNT MANAGER (review MUST 1; the HQ setup\'s brand new venue has none: the team), the website self sign-up against the team',
              all(m['signer_rule'] == 'account_manager' and m['manager'] in ('Harry Finch', 'Kayla Prentice') for m in hq_)
              and all(m['signer_rule'] == 'account_manager' and m['manager'] == '' for m in d['messages'] if m['id'] == 'hq_welcome')
              and all(m['signer_rule'] == 'met_or_team' for m in d['messages'] if m['id'] in ('website_welcome', 'website_ready_email')), [(m['id'], m['signer_rule'], m.get('manager')) for m in hq_])
        old_ = [m for m in d['messages'] if m['id'] == 'signin_link_email_older_code']
        # INBOX 1113 (4): it said "Sign in by 31 December" and was RED (review MUST 2). The Worker now reads a code recorded while a
        # later offer was in force as that offer (vpaOfferAtRecord), so the prospect HQ set up 3 days before on OFFER-DEC-2026 is told 31 January.
        check('3 Dec 2026: HQ\'s new sign-in link email for a prospect HQ set up (3 days before) on OFFER-DEC-2026 says "Sign in by 31 January", never 31 December, and PASSES (INBOX 1113)',
              old_ and all(m.get('code') == 'OFFER-DEC-2026' and m['found']['offer_dates'] == ['31 January'] and m['reasons'] == [] for m in old_), [(m.get('code'), m['found'], m['reasons']) for m in old_])
        new_ = [m for m in d['messages'] if m['id'] == 'signin_link_email']
        check('3 Dec 2026: the same email for a prospect on the offer in force says "Sign in by 31 January to keep $2.50"', new_ and all(m['found']['offer_dates'] == ['31 January'] and m['reasons'] == [] for m in new_),
              [(m['found'], m['reasons']) for m in new_])
        am_ = [m for m in d['messages'] if m['id'] in ('signin_link_email_am', 'day3_hello_am', 'card_reminder_early_am', 'cancel_month_ends_note_am')]
        # INBOX 1119 (3): the voice is no longer stubbed: a venue SET UP by Kayla (or Harry) whose ACCOUNT MANAGER is the other one is
        # signed, From line and sign-off, by the manager; on the base Worker these 8 were signed by whoever set it up
        check('3 Dec 2026: set up by one person, account manager another: the sign-in link email, the day-3 email, a card reminder and the cancelled-month note come From the MANAGER at venueplay and PASS (INBOX 1119 (3))',
              len(am_) == 8 and all(m.get('set_up_by') and m['manager'] and m['set_up_by'] != m['manager'] and m['reasons'] == []
                                    and m.get('from', '').startswith(m['manager'].split(' ')[0] + ' at venueplay <') for m in am_),
              [(m['id'], m['sample'], m.get('from'), m.get('set_up_by'), m['manager'], m['reasons']) for m in am_])
        dn_ = [m for m in d['messages'] if m['id'] == 'signin_link_email_am_dean']
        check('3 Dec 2026: Dean as the account manager (set up by Harry or Kayla): plain "venueplay", signed "the venueplay team", never Dean and never the setup\'s sender',
              len(dn_) == 2 and all(m['manager'] == '' and m.get('from', '').startswith('venueplay <') and m['found'].get('signer') == 'the venueplay team' and m['reasons'] == [] for m in dn_),
              [(m.get('from'), m['found'].get('signer'), m['reasons']) for m in dn_])
        fr_ = [m for m in d['messages'] if m['id'] == 'day3_hello_am_failed_read']
        # Tue 15 new-01 (review S1 of process-ready-5c): on the base Worker these 2 came "<setup's sender> at venueplay" over the manager's sign-off
        check('3 Dec 2026: the day-3 email when the manager CANNOT be read at send time (set up by the other person, the Mac\'s words signed by the manager): From plain "venueplay", the sign-off the manager\'s, PASS (Tue 15 new-01)',
              len(fr_) == 2 and all(m.get('manager_read') == 'failed' and m.get('from', '').startswith('venueplay <') and m['found'].get('signer', '').startswith(m['manager'])
                                    and m['set_up_by'] != m['manager'] and m['reasons'] == [] for m in fr_),
              [(m['sample'], m.get('from'), m['found'].get('signer'), m.get('set_up_by'), m['manager'], m['reasons']) for m in fr_])
        fw_ = [m for m in d['messages'] if m['id'] == 'signin_link_email_failed_read']
        # Main 1174 (row 733, trial-merge-5e): before it, this email came "<setup's sender> at venueplay", signed by the setup's sender
        check('3 Dec 2026: the Worker\'s own sign-in link email when the manager CANNOT be read: From plain "venueplay", signed "the venueplay team" only, PASS (main 1174)',
              len(fw_) == 2 and all(m.get('manager_read') == 'failed' and m.get('from', '').startswith('venueplay <') and m['found'].get('signer') == 'the venueplay team'
                                    and m['reasons'] == [] for m in fw_),
              [(m['sample'], m.get('from'), m['found'].get('signer'), m['reasons']) for m in fw_])
        fs_ = [m for m in d['messages'] if m['id'] == 'day3_hello_am_failed_read_same']
        # trial-merge-5f (review of 733-plain (d)): the Mac signs the person the old fallback named (the manager set it up too), so split
        # sees one person and only vpaProspectVoice's failed-read guard keeps the From plain (proven below on a Worker without the guard)
        check('3 Dec 2026: the day-3 email on a failed read when the manager also set the venue up (the Mac signs that same person): From plain "venueplay", the manager\'s sign-off, PASS (main 1174)',
              len(fs_) == 2 and all(m.get('manager_read') == 'failed' and m.get('from', '').startswith('venueplay <') and m['found'].get('signer', '').startswith(m['manager'])
                                    and m['set_up_by'] == m['manager'] and m['reasons'] == [] for m in fs_),
              [(m['sample'], m.get('from'), m['found'].get('signer'), m.get('set_up_by'), m['manager'], m['reasons']) for m in fs_])
        check('3 Dec 2026: the table says where the offer in force came from', 'offer in force: OFFER-JAN-2027, sign in by 31 January' in text, text[:300])

# trial-merge-5f (review of 733-plain, section 3 and (d)): a copy of THIS Worker WITHOUT vpaProspectVoice's failed-read guard (the 5d
# voice: a failed read names the setup's sender). Each of the two guards is then proven ON ITS OWN at the standing level:
#   split alone: the Mac signs the manager, the voice is the setup's (other) sender, so split must still make the From plain (the job of
#     the standing row main 1174 removed: const split = false turns this red);
#   the guard alone: the Mac signs the setup's sender (the _same row) or the Worker signs its own words, so a revert is a FAIL "must be plain".
GUARD = '    if (am.unread) return plain;'
ng = os.path.join(TMP, 'noguard')
os.makedirs(os.path.join(ng, 'venueplay-backend', 'worker'))
os.makedirs(os.path.join(ng, 'venueplay', 'app'))
os.symlink(os.path.join(ROOT, 'venueplay', 'emails'), os.path.join(ng, 'venueplay', 'emails'))
open(os.path.join(ng, 'venueplay', 'app', 'vp-offer.js'), 'w').write(open(os.path.join(ROOT, 'venueplay', 'app', 'vp-offer.js')).read())
wsrc = open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')).read()
check('the failed-read guard is in this Worker exactly once (the line the next checks take out)', wsrc.count(GUARD + '\n') == 1, wsrc.count(GUARD + '\n'))
open(os.path.join(ng, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), 'w').write(wsrc.replace(GUARD + '\n', '', 1))
code, d, text = run_on(smc.parse_when('2026-12-03'), tree=ng)
ng_fr = [m for m in d['messages'] if m['id'] == 'day3_hello_am_failed_read']
check('WITHOUT the guard, split alone: the day-3 email signed by the manager while the voice is the setup\'s other sender still comes From plain "venueplay" and PASSES',
      len(ng_fr) == 2 and all(m.get('from', '').startswith('venueplay <') and m['reasons'] == [] for m in ng_fr),
      [(m['sample'], m.get('from'), m['reasons']) for m in ng_fr])
ng_g = [m for m in d['messages'] if m['id'] in ('day3_hello_am_failed_read_same', 'signin_link_email_failed_read')]
check('WITHOUT the guard: the Mac-signed _same row and the Worker\'s own sign-in link email come "<setup\'s sender> at venueplay" and FAIL "must be plain" (the check catches a revert of the guard)',
      len(ng_g) == 4 and all(re.match(r'(Harry|Kayla) at venueplay <', m.get('from') or '') and any(r.endswith(FR_PLAIN) for r in m['reasons']) for m in ng_g),
      [(m['id'], m['sample'], m.get('from'), m['reasons']) for m in ng_g])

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
srcf = [m for m in d['messages'] if m['id'] == 'offer_in_force_sources'][0]
check('...and the Worker (FEB) disagreeing with vp-offer.js (JAN) is a FAIL "the offer in force disagrees" (review MUST 3)',
      len(srcf['reasons']) == 1 and srcf['reasons'][0].startswith('the offer in force disagrees: Worker says OFFER-FEB-2027, vp-offer.js says OFFER-JAN-2027'), srcf['reasons'])
check('...and the HQ welcome, which does not name 28 February, is RED against it', au and all(m['reasons'] and '28 February' not in m['found']['offer_dates'] for m in [x for x in d['messages'] if x['id'] == 'hq_welcome']),
      [m['reasons'] for m in d['messages'] if m['id'] == 'hq_welcome'])

# and WITHOUT one: vp-offer.js forDate(now) + SERVES decides (a bare Worker that defines nothing else, so only the offer is read)
bare = os.path.join(TMP, 'bare')
os.makedirs(os.path.join(bare, 'venueplay-backend', 'worker'))
os.makedirs(os.path.join(bare, 'venueplay', 'app'))
# (vp-offer.js without its inForce, as on a tree before row 1050, so the forDate + SERVES path is the one proven)
open(os.path.join(bare, 'venueplay', 'app', 'vp-offer.js'), 'w').write(open(os.path.join(ROOT, 'venueplay', 'app', 'vp-offer.js')).read().replace('inForce: inForce, ', ''))
open(os.path.join(bare, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), 'w').write('var nothing_here = 1;\n')
code, d, text = run_on(smc.parse_when('2026-12-03'), tree=bare)
check('a Worker with no offer in force of its own: vp-offer.js decides, and on 3 Dec 2026 its SERVES map makes December the JANUARY offer',
      d['offer'].get('code') == 'OFFER-JAN-2027' and 'forDate(now) + SERVES' in d['offer'].get('source', '') and code == 3, (d['offer'], code))

# extra messages (the day 30 / day 60 words): a list file
xf = os.path.join(TMP, 'x.json')
json.dump({'messages': [{'id': 'process_day30_text', 'channel': 'sms', 'with_email': True, 'text': "venueplay: Hi Nicole, just a reminder you haven't signed in yet. Your sign-in link: {link} We've emailed it too, check junk. Need help? Call 07 5228 3667. Opt out: {stop}"},
                        {'id': 'process_day60_text', 'channel': 'sms', 'with_email': True, 'text': "venueplay: Hi Nicole, just a reminder you haven't signed in yet. Your sign-in link: {link} Need help? Call 07 5228 3667. Opt out: {stop}"}]}, open(xf, 'w'))
code, d, text = run_on(smc.parse_when('2026-12-03'), extra=[xf])
x = {m['id']: m['reasons'] for m in d['messages'] if m['id'].startswith('process_day')}
check('--messages: an added day 30 text with the junk line PASSES, a day 60 one without it FAILS, and the run exits 1',
      x.get('process_day30_text') == [] and x.get('process_day60_text') == ['goes with an email but has no "We\'ve emailed it too, check junk."'] and code == 1, (x, code))

# KNOWN-OPEN (review MUST 1): only an entry naming the message AND words of each of its reasons excuses it; the file is empty in the repo
ko = smc.load_known_open(os.path.join(ROOT, 'tools', 'standing-check-known-open.json'))
check('the repo\'s known-open list loads and every entry names id, reason, name, date and owner (it ships EMPTY; main / Dean fill it)', isinstance(ko, list), ko)
kf = os.path.join(TMP, 'ko.json')
json.dump({'known_open': [{'id': 'website_welcome', 'reason': 'offer date 31 December', 'name': 'the self sign-up welcome date', 'date': '2026-12-03', 'owner': 'row 1050'}]}, open(kf, 'w'))
code, d, text = run_on(smc.parse_when('2026-12-03'), tree=bare, known=kf)
m_ = {'id': 'website_welcome', 'reasons': ['offer date 31 December but the offer in force is 31 January (OFFER-JAN-2027)']}
k_ = smc.load_known_open(kf)
check('a listed failure (id + words of its reason) is KNOWN-OPEN with who and when', smc.known_open_for(m_, k_) is not None
      and smc.verdict(dict(m_, known_open=k_[0])).startswith('KNOWN-OPEN: offer date 31 December') and 'listed 2026-12-03 by row 1050' in smc.verdict(dict(m_, known_open=k_[0])), '')
check('a message with a SECOND reason the list does not name stays a FAIL', smc.known_open_for(dict(m_, reasons=m_['reasons'] + ['signed "the venueplay team" but the account manager is Harry Finch']), k_) is None, '')
check('the same words under another message id stay a FAIL', smc.known_open_for(dict(m_, id='hq_welcome'), k_) is None, '')
json.dump({'known_open': [{'id': 'hq_welcome', 'reason': 'x', 'name': 'n', 'date': '3 Dec', 'owner': ''}]}, open(kf, 'w'))
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    code = smc.main(['x', '--tree', bare, '--date', '2026-12-03', '--known-open', kf])
check('an entry without an owner or a YYYY-MM-DD date stops the run (exit 3), never a quiet pass', code == 3 and 'needs id, reason, name, date' in buf.getvalue(), (code, buf.getvalue()[-200:]))

# the Mac half, on a fake Mac folder (the real files are not in the repo): the child process, its rules, and a broken file
mac = os.path.join(TMP, 'mac')
os.makedirs(os.path.join(mac, 'prospects'))
os.makedirs(os.path.join(mac, 'offer-lists'))
CALROWS = [{'key': 'nov', 'ym': '2026-11', 'from': '2026-10-10', 'ends': '2026-11-30'}, {'key': 'dec', 'ym': '2026-12', 'from': '2026-11-10', 'ends': '2026-12-31'},
           {'key': 'jan', 'ym': '2027-01', 'from': '2026-11-11', 'ends': '2027-01-31'}]
json.dump({'offers': CALROWS}, open(os.path.join(mac, 'offer-lists', 'offer-calendar.json'), 'w'))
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
srcm = [m for m in d['messages'] if m['id'] == 'offer_in_force_sources'][0]
check('Mac half: offer-calendar.json is a third source and agrees today (OFFER-JAN-2027)', 'offer-calendar.json OFFER-JAN-2027' in srcm['found']['offer_dates'] and srcm['reasons'] == [], srcm)
check('Mac half: any FAIL makes the run exit 1', code == 1, code)
json.dump({'offers': CALROWS + [{'key': 'feb', 'ym': '2027-02', 'from': '2026-12-01', 'ends': '2027-02-28'}]}, open(os.path.join(mac, 'offer-lists', 'offer-calendar.json'), 'w'))
code, d, text = run_on(smc.parse_when('2026-12-03'), mac=mac)
srcm = [m for m in d['messages'] if m['id'] == 'offer_in_force_sources'][0]
check('a month row added ONLY to offer-calendar.json (February from 1 Dec): RED "the offer in force disagrees" (review MUST 3)',
      srcm['reasons'] and 'offer-calendar.json says OFFER-FEB-2027' in srcm['reasons'][0] and 'vp-offer.js says OFFER-JAN-2027' in srcm['reasons'][0], srcm['reasons'])
json.dump({'offers': CALROWS}, open(os.path.join(mac, 'offer-lists', 'offer-calendar.json'), 'w'))
open(os.path.join(mac, 'prospect_nudge.py'), 'w').write('def sms_text(p, kind):\n    raise RuntimeError("broken on purpose")\n')
code, d, text = run_on(smc.parse_when('2026-12-03'), mac=mac)
check('Mac half: a file that cannot render is NOT RENDERED by name, never a quiet pass', 'prospect_nudge' in d['errors'] and 'NOT RENDERED prospect_nudge' in text, (d['errors'], text[-300:]))

print('%d of %d checks passed' % (ran - bad, ran))
sys.exit(1 if bad else 0)
