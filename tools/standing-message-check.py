#!/usr/bin/env python3
"""THE STANDING MESSAGE CHECK (INBOX 1051 and 1052, Dean 3 Dec 2026: the 31 December date, 'the venueplay team' sign-off and
test prospects asking Dean "should never even have happened").

It renders EVERY automatic venue message for sample venues on ONE date (today in Brisbane, or --date), offline, and FAILS
when a message breaks one of Dean's standing rules. It sends nothing, reads no database and opens no network connection.

    python3 tools/standing-message-check.py                      the Worker messages of this tree, today (the release gate's form)
    python3 tools/standing-message-check.py --mac ~/venue-enrich also the Mac's texts and emails (the daily Mac run's form)
    python3 tools/standing-message-check.py --date 2026-12-03    another day (YYYY-MM-DD or YYYY-MM-DDTHH:MM, Brisbane)
    python3 tools/standing-message-check.py --tree DIR           another repo tree (a `git archive` of origin/main, say)
    python3 tools/standing-message-check.py --messages FILE      more messages to judge: a JSON list, or {"messages": [...]}
                                                                 (the day 30 / day 60 words, builds/row-d30-2dec/messages.json)
    python3 tools/standing-message-check.py --json OUT           also write every message and verdict to OUT
Anything else (-h and --help included) prints this and runs NOTHING (exit 2).
    python3 tools/standing-message-check.py --known-open FILE   the known-open list (default tools/standing-check-known-open.json)
Exit 0 every message PASS; 1 any FAIL; 2 bad arguments; 3 a message could not be rendered (that is never a pass).
KNOWN-OPEN (review MUST 1): a failure stays a failure unless main / Dean LIST it in tools/standing-check-known-open.json
({"known_open": [{"id", "reason", "name", "date", "owner"}]}: the message id, words found in its failure reason, what it is,
the day it was listed, who owns the fix). Then it prints KNOWN-OPEN with those words and does not fail the exit code. The
file is EMPTY in the repo. An entry missing a field stops the run (exit 3), never a quiet pass.

WHERE EACH MESSAGE COMES FROM (the code that really sends it, never a copy of its words):
  Worker  venueplay-backend/worker/venueplay-api-FULL.js, run under jsc by tools/standing-message-render.js with the clock set
          to the date asked: HQ > Set up a prospect (vpaProspectSetUp -> vpaFireProspectWelcome, caught at api.resend.com), the
          autopilot's set-up for an Instantly yes (same route, via autopilot_prospect, sender = the mailbox they wrote to, offer =
          the offer in force), the website self sign-up (same route via self_signup; vpsRenderReady + vpsReadyText), HQ's sign-in
          text (vpaSigninTextBody), the card reminders day 3 / one week / last day, email and text, deal and no deal
          (vpaRenderProspectReminder, vpaReminderSmsText), the cancel page words (vpaTrialCancelText, vpaTrialCancelledText).
  Mac     (--mac DIR, a copy of ~/venue-enrich; imported in a child process with every socket refused and the autopilot's
          folders pointed at a temp dir): the welcome text (prospect_nudge.sms_text 'signup'), the old day 3 and day 27 texts
          while they are on, prospect_process.words() for day3 / day6 / save3 (thread email + text) and hello_words() (the
          hello@ email) for Harry, Dean and no one as account manager, deal and no deal, and the Instantly reply
          (prospect-autopilot.draft_reply) from Harry's and Dean's mailboxes, and the offer code a Mac-made set-up sends the
          Worker (offer_now(offer_code_from_thread(...)), for a reply to the /offer-dec email and for no link at all).
NOT RENDERED HERE (said, never silent): the Instantly campaign emails and the offer countdown emails (their words live in
Instantly, Fable's area; nothing on this Mac holds them), the help desk's own signature on a website reply.

THE OFFER IN FORCE: the Worker's offerInForce / vpaOfferInForce(env, now) once the tree has one (INBOX 1050), else
venueplay/app/vp-offer.js (VPOffer.inForce(now), else forDate(now) then its SERVES map). The table header says which. Every
place that holds it must AGREE (row offer_in_force_sources): the Worker, vp-offer.js and, with --mac, the Mac's
offer-lists/offer-calendar.json (the last row whose 'from' has come): a month added to one and not the others is a FAIL.

THE RULES (each FAIL says which, in words):
  (a) offer date: every "sign in by <day>" / "before <day>" / "the <Month> offer" in a message is the offer in force's day,
      and a Mac-made set-up never sends the Worker a code that ends before the offer in force (INBOX 1050).
  (b) signer: EVERY prospect email (welcomes, sign-in link, card reminders, process day3 / day6 / save3 / day30 / day60,
      thread or hello@, the Instantly reply) is signed by the venue's account manager, first or full name, Dean too when he is
      the manager (Dean 1039(3) "sign them off as the person that's been emailing them"; the words page "Emails are signed by
      the venue's account manager"; review 1051 MUST 1). "the venueplay team" only where there is no manager (a website self
      sign-up). A text names nobody.
  (c) price: no $ figure at all, except: a welcome may carry the offer rate (only beside the offer in force's date), the
      standard rate and the plan total at either; a deal message (save3 or a card reminder for a venue ON a deal) may carry
      that venue's deal rate and the standard rate. (memory dont-touch-a-price, offer-not-state, no-offers-on-home-page.)
  (d) a welcome or sign-in TEXT that goes with an email says "We've emailed it too, check junk." (Dean 6 Nov; the website
      ready text's approved "We've emailed your login too, check junk." also counts) and every text fits in 2 SMS parts
      with a real-length link and opt-out link (GSM-7 160/153, anything else UCS-2 70/67).
  (e) house lints: no long dash, "venueplay" never "VenuePlay", no phone but 07 5228 3667 (and the venue's own login mobile
      where the message tells them their login), no .dev link, no "Gflam", no "90" and no "expir" (except day 27's approved
      "expires in 3 days"), no "roster", nothing unfilled ({x} or {{x}}).
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import datetime, importlib.util, json, os, re, socket, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
JSC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jsc_sandbox.py')   # jsc under sandbox-exec: no file writes, no network (tools/jsc_sandbox.py, 5 Dec 2026)
BNE = datetime.timezone(datetime.timedelta(hours=10))
SUPPORT = '07 5228 3667'
JUNK_LINES = ("We've emailed it too, check junk.", "We've emailed your login too, check junk.")
MANAGERS = {'Harry': 'Harry Finch', 'Kayla': 'Kayla Prentice', 'Sarah': 'Sarah James', 'Dean': 'Dean Tindale'}
TEAM = 'the venueplay team'
LINK_SAMPLE = 'venueplay.com.au/s/ABCDEFGHJKMN?m=t3'          # the short sign-in link with its tag, as the Worker puts it in a text
STOP_SAMPLE = 'api.venueplay.com.au/stop/' + '0' * 48          # the opt-out link, its real length
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
# The samples. 'worst' is the longest the texts must survive: a 15-letter first name and a 60-character venue name.
SAMPLES = [
    {'key': 'typical', 'first': 'Nicole', 'venue': 'Lunatic Hotel & Motel', 'email': 'nicole@lunatic.example', 'mobile': '0412 345 678',
     'sender_name': 'Harry Finch', 'sender_email': 'harry@venueplay.com.au'},
    {'key': 'worst', 'first': 'Maximilianjames', 'venue': 'The Grand Royal Exchange Hotel and Riverside Bistro Brisbane',
     'email': 'max@grand.example', 'mobile': '0498 765 432', 'sender_name': 'Kayla Prentice', 'sender_email': 'kayla@venueplay.com.au'},
]
USAGE = __doc__.split('THE RULES')[0]


# ------------------------------------------------------------------------------------------------ small helpers
GSM7 = set('@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà')
GSM7_EXT = set('^{}\\[~]|€')


def segments(text):
    """(parts, 'GSM-7' or 'UCS-2'): GSM-7 160 / 153 a part (extension characters count twice), else UCS-2 70 / 67."""
    if all(c in GSM7 or c in GSM7_EXT for c in text):
        n = sum(2 if c in GSM7_EXT else 1 for c in text)
        return (1 if n <= 160 else -(-n // 153)), 'GSM-7'
    n = len(text)
    return (1 if n <= 70 else -(-n // 67)), 'UCS-2'


def fill_sms(text):
    return text.replace('{link}', LINK_SAMPLE).replace('{stop}', STOP_SAMPLE)


def parse_when(s):
    """--date: 'YYYY-MM-DD' (10:00 Brisbane that day) or 'YYYY-MM-DDTHH:MM' (Brisbane). None = now."""
    if not s:
        return datetime.datetime.now(BNE)
    m = re.match(r'^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?$', s)
    if not m:
        raise ValueError('--date takes YYYY-MM-DD or YYYY-MM-DDTHH:MM (Brisbane)')
    y, mo, d, h, mi = (int(x) if x else None for x in m.groups())
    return datetime.datetime(y, mo, d, 10 if h is None else h, mi or 0, tzinfo=BNE)


def offer_codes(tree):
    """FOUNDING_CODES for the sample Worker: every code vp-offer.js lists (Dean has every 2027 code in the live value)."""
    try:
        return ','.join(sorted(set(re.findall(r"code:\s*'(OFFER-[A-Z]{3}-20\d\d)'", open(os.path.join(tree, 'venueplay', 'app', 'vp-offer.js')).read()))))
    except OSError:
        return ''


# ------------------------------------------------------------------------------------------------ the rules
DAY_RX = r'(\d{1,2}) (%s)' % '|'.join(MONTHS)
OFFER_DATE_RXS = [re.compile(r'(?i)\bsign(?:ed)?[ -]in by ' + DAY_RX), re.compile(r'(?i)\block (?:it |this |the offer )?in by ' + DAY_RX), re.compile(r'(?i)\b(?:start|join|sign up)\w*(?: [a-z]+){0,4} (?:by|before) ' + DAY_RX),
                  re.compile(r'(?i)\bbefore ' + DAY_RX + r'\b(?! to)')]
OFFER_MONTH_RX = re.compile(r'(?i)\b(?:the|our) (%s) offer\b' % '|'.join(MONTHS))
PRICE_RX = re.compile(r'\$\s?\d[\d,]*(?:\.\d{1,2})?')
PHONE_RX = re.compile(r'(?<![\d/=?&])(?:\+?61 ?|0)[2-478](?:[ -]?\d){8}(?!\d)|(?<!\d)1[38]00(?:[ -]?\d){6}(?!\d)')
LONG_DASHES = chr(0x2014) + chr(0x2013)    # the em dash and the en dash (house rule: never in anything a person reads)
EXPIRY_OK = ('expires in 3 days',)       # day 27's words, approved by Dean 23 Nov 2026 (prospect_nudge.py SMS_TEXT_DAY27 note)


def _code_end(code):
    m = re.match(r'^[A-Z]{2,8}-([A-Z]{3})-(20\d\d)$', str(code or ''))
    mons = [x[:3].upper() for x in MONTHS]
    return (int(m.group(2)), mons.index(m.group(1)) + 1) if m and m.group(1) in mons else None


def money(s):
    return '$%.2f' % float(s.replace('$', '').replace(',', '').strip())


def norm_space(s):
    return re.sub(r'[ \t\u00a0]+', ' ', s or '')


def signoff(text):
    """The lines after the LAST "Cheers," up to the website line: ['Harry', 'the venueplay team'] or ['Harry Finch', 'venueplay']."""
    lines = [l.strip() for l in (text or '').replace('\r', '').split('\n')]
    at = [i for i, l in enumerate(lines) if re.match(r'(?i)^cheers,?$', l)]
    if not at:
        return None
    out = []
    for l in lines[at[-1] + 1:]:
        if not l:
            if out: break
            continue
        if l.lower() in ('venueplay.com.au', 'https://venueplay.com.au'):
            break
        out.append(l)
    return out


def judge(m, offer):
    """One message -> (found, reasons). found: offer dates, prices, signer, junk, parts. reasons: [] = PASS."""
    if m.get('channel') == 'sources':
        # the offer in force from every place that holds it must agree (review MUST 3): the Worker, vp-offer.js, offer-calendar.json
        src = {k: v for k, v in (m.get('sources') or {}).items() if v is not None}
        found = {'offer_dates': ['%s %s' % (k, v) for k, v in sorted(src.items())], 'signer': '-'}
        if len(set(src.values())) > 1:
            return found, ['the offer in force disagrees: %s' % ', '.join('%s says %s' % (k, v) for k, v in sorted(src.items()))]
        return found, []
    if m.get('channel') == 'setup':
        # a Mac-made set-up call: its offer code must not END before the offer in force (INBOX 1050)
        code, want = m.get('code'), (offer or {}).get('code')
        found = {'offer_dates': [code or '(none)'], 'signer': '-'}
        if want and (not code or _code_end(code) is None or _code_end(code) < _code_end(want)):
            return found, ['the set-up sends %s but the offer in force is %s (%s)' % (code or 'no offer code', want, (offer or {}).get('day'))]
        return found, []
    text = norm_space(m.get('text') or '')
    if m.get('channel') == 'sms':
        text = fill_sms(text)
    reasons, found = [], {}
    # (a) offer date
    dates = []
    for rx in OFFER_DATE_RXS:
        dates += ['%d %s' % (int(d), mo.capitalize()) for d, mo in rx.findall(text)]
    dates = sorted(set(dates))
    months = sorted(set(x.capitalize() for x in OFFER_MONTH_RX.findall(text)))
    found['offer_dates'] = dates + ['the %s offer' % x for x in months]
    want = (offer or {}).get('day') or ''
    for d in dates:
        if not want:
            reasons.append('offer date %s but no offer is in force today' % d)
        elif d != want:
            reasons.append('offer date %s but the offer in force is %s (%s)' % (d, want, offer.get('code')))
    for mo in months:
        if not want or not want.endswith(' ' + mo):
            reasons.append('names "the %s offer" but the offer in force is %s' % (mo, want or 'none'))
    # (c) price
    prices = sorted(set(money(p) for p in PRICE_RX.findall(text)))
    found['prices'] = prices
    rule = m.get('price_rule') or 'none'
    std, rate = (offer or {}).get('standard') or '$3.00', (offer or {}).get('rate') or '$2.50'
    if rule == 'offer':
        players = int(m.get('players') or 10)
        ok = {std, '$%.2f' % (players * float(std[1:]))}
        if dates and all(d == want for d in dates):
            ok |= {rate, '$%.2f' % (players * float(rate[1:]))}
        elif dates:
            ok |= {rate, '$%.2f' % (players * float(rate[1:]))}     # the wrong date is the reason already
        elif rate in prices:
            reasons.append('price %s with no offer in force date beside it' % rate)
    elif rule == 'deal':
        deal = m.get('deal') or {}
        ok = {deal.get('rate'), deal.get('standard')} - {None}
    else:
        ok = set()
    bad = [p for p in prices if p not in ok]
    if bad:
        reasons.append('price %s where Dean\'s rules allow %s' % (', '.join(bad), ', '.join(sorted(ok)) if ok else 'no price'))
    # (b) signer
    srule = m.get('signer_rule') or ('none' if m.get('channel') in ('sms', 'page') else 'skip')
    if srule in ('met_or_team', 'account_manager'):
        so = signoff(m.get('text') or '')
        found['signer'] = ' / '.join(so) if so else '(none)'
        if so is None:
            reasons.append('no sign-off ("Cheers," then a name)')
        elif srule == 'met_or_team':
            met = (m.get('met') or '').strip()
            if met.lower() == 'dean':
                met = ''
            want_so = ([met] if met else []) + [TEAM]
            if so[:len(want_so)] != want_so:
                reasons.append('signed "%s" but this message is signed %s' % (' / '.join(so), '"%s / the venueplay team" (the person they met)' % met if met else '"the venueplay team" (no person they met)'))
            if any(re.search(r'\bDean\b', l) for l in so):
                reasons.append('signed by Dean on a message that is never Dean (D1)')
        else:
            mgr = (m.get('manager') or '').strip()
            ok_first = {mgr, mgr.split(' ')[0]} if mgr else {TEAM}
            if not so or so[0] not in ok_first:
                reasons.append('signed "%s" but the account manager is %s' % (' / '.join(so) or '(nothing)', mgr or '(not set: "the venueplay team")'))
            # INBOX 1119 (3): the From line is the same voice. "<first> at venueplay" must be the manager; no manager (or Dean) = plain
            # "venueplay". Only judged where the renderer handed the From over (a Mac message has none). A Worker email
            # (from_rule) with no From is a FAIL of its own (row new-13, process-ready-5c N3), never a silent skip.
            fm = re.match(r'\s*([^<]*?)\s+at venueplay\s*<', m.get('from') or '')
            want_from = mgr.split(' ')[0] if mgr and mgr.split(' ')[0].lower() != 'dean' else ''   # Dean is never on a From line
            # Tue 15 new-01: on a FAILED manager read the Worker cannot know the manager, so the From is not judged against it; it
            # may still only name the person the words are signed by. Every message: one person on the From line and the sign-off
            # (a sign-off by the team names nobody, so any From goes with it).
            who = so[0].split(' ')[0] if so and so[0] != TEAM else ''
            if m.get('from_rule') and not (m.get('from') or '').strip():
                reasons.append('no From line: a Worker email must hand its From over, or the From rule cannot be judged')
            elif m.get('from') and (fm.group(1) if fm else '') != want_from and m.get('manager_read') != 'failed':
                reasons.append('From "%s" but the account manager is %s' % (m.get('from'), mgr or '(not set: plain "venueplay")'))
            elif fm and who and fm.group(1) != who:
                reasons.append('From "%s" over a sign-off by %s: two people on one email' % (m.get('from'), so[0]))
            # Main 1174 (row 733, 7 Dec 2026): a FAILED manager read is plain "venueplay" on every Worker email, whoever the words
            # are signed by: the Worker cannot know the manager, so it never names the setup's sender (who may not be the manager).
            if m.get('manager_read') == 'failed' and fm:
                reasons.append('From "%s" on a failed manager read: it must be plain "venueplay" (main 1174)' % m.get('from'))
    elif srule == 'none':
        names = [n for n in MANAGERS if re.search(r'\b%s\b' % n, text) and n not in (m.get('venue') or '')]
        found['signer'] = '(names nobody)' if not names else ', '.join(names)
        if names:
            reasons.append('a %s that names %s (texts name nobody)' % (m.get('channel'), ', '.join(names)))
    else:
        found['signer'] = '(help desk adds it)' if srule == 'helpdesk' else '-'
    # (d) junk line + SMS parts
    if m.get('channel') == 'sms':
        n, enc = segments(text)
        found['sms'] = '%d %s (%d ch)' % (n, enc, len(text))
        if n > 2 and m.get('parts_rule', True):
            reasons.append('%d SMS parts (%s, %d characters with real links): over 2' % (n, enc, len(text)))
        elif n > 2:
            found['sms'] += ' NOTE: over 2 parts (not judged: not a welcome, sign-in or process text)'
        if m.get('with_email') and m.get('junk_rule', True):
            has = any(j in text for j in JUNK_LINES)
            found['junk'] = 'yes' if has else 'NO'
            if not has:
                reasons.append('goes with an email but has no "We\'ve emailed it too, check junk."')
        else:
            found['junk'] = '-'
    # (e) house lints
    raw = m.get('text') or ''
    if any(c in raw for c in LONG_DASHES):
        reasons.append('a long dash')
    if re.search(r'VenuePlay', raw):
        reasons.append('"VenuePlay", not "venueplay"')
    if re.search(r'(?i)gflam', raw):
        reasons.append('"Gflam" in a venue message')
    if re.search(r'(?i)\b[a-z0-9.-]+\.(?:workers\.)?dev\b', raw):
        reasons.append('a .dev link')
    own = re.sub(r'\D', '', m.get('own_mobile') or '')
    for ph in PHONE_RX.findall(raw):
        digits = re.sub(r'\D', '', ph)
        if digits != '0752283667' and digits != own:
            reasons.append('the phone number %s (only %s)' % (ph.strip(), SUPPORT))
    low = raw.lower()
    for ok_words in EXPIRY_OK if m.get('expiry_ok') else ():
        low = low.replace(ok_words, '')
    if re.search(r'\b90\b', low):
        reasons.append('"90" (no 90-day line)')
    if re.search(r'expir', low):
        reasons.append('"expires" words in a link message')
    if re.search(r'(?i)\broster\b', raw):
        reasons.append('"roster"')
    left = re.findall(r'\{\{?[a-z_]+\}?\}', text)
    if left:
        reasons.append('unfilled %s' % ', '.join(sorted(set(left))))
    return found, reasons


# ------------------------------------------------------------------------------------------------ the Worker half
WORKER_RULES = {   # id -> extra fields (price rule; signer rule is set by the renderer)
    'hq_welcome': {'price_rule': 'offer'}, 'hq_welcome_resend': {'price_rule': 'offer'}, 'autopilot_welcome': {'price_rule': 'offer'}, 'website_welcome': {'price_rule': 'offer'},
}


def render_worker(tree, now):
    worker = os.path.join(tree, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')
    js = os.path.join(HERE, 'standing-message-render.js')
    if not os.path.isfile(worker) or not os.path.isfile(js) or not os.path.isfile(JSC):
        raise RuntimeError('cannot render the Worker messages: %s' % ('no jsc' if not os.path.isfile(JSC) else 'no ' + (worker if not os.path.isfile(worker) else js)))
    with tempfile.TemporaryDirectory(prefix='smc-') as td:
        inp = os.path.join(td, 'in.json')
        json.dump({'worker': worker, 'root': tree, 'now_ms': int(now.timestamp() * 1000), 'founding_codes': offer_codes(tree), 'samples': SAMPLES}, open(inp, 'w'))
        r = subprocess.run([JSC, js, '--', inp], capture_output=True, text=True, timeout=180)
    out = r.stdout.split('@@', 1)
    if len(out) != 2:
        raise RuntimeError('the Worker renderer printed no answer: ' + (r.stdout + r.stderr)[-400:])
    d = json.loads(out[1])
    for m in d.get('messages') or []:
        m.update(WORKER_RULES.get(m['id'], {}))
        if m['id'].startswith('card_reminder_text_'):
            m['parts_rule'] = False      # the Worker's own card reminder texts: 2 parts is the welcome / sign-in / process rule (INBOX 1052)
        if m['id'].startswith('card_reminder_') and m.get('deal'):
            m['price_rule'] = 'deal'
        s = next((x for x in SAMPLES if x['key'] == m.get('sample')), {})
        m['venue'] = s.get('venue', '')
        if m['channel'] == 'email' and not m['id'].startswith('website_'):
            # review MUST 1 (Dean 1039(3), the words page): every prospect email is signed by the account manager (the sample's
            # sender is its account manager); only the website self sign-up has none ("the venueplay team")
            m['signer_rule'], m['manager'] = 'account_manager', s.get('sender_name', '')
            # row new-13 (review process-ready-5c N3): a Worker email always hands its From over, so the From rule is judged on
            # every one of them; one that comes back with no From FAILS by name, never a quiet skip (only a Mac message has none)
            m['from_rule'] = True
            if 'manager_is' in m:
                # INBOX 1119 (3): a venue set up by one person (set_up_by) whose account manager is another (manager_is; '' = Dean,
                # signed "the venueplay team"): judged against the MANAGER, never the setup's sender
                m['manager'] = m['manager_is']
        if m['id'] == 'hq_welcome':
            # INBOX 1113 (4) / 1118: the HQ setup's own welcome is for a venue the setup has just made: no account manager can be
            # set yet, so it is judged against "the venueplay team". The account manager case is hq_welcome_resend (a venue
            # whose manager is set on its Prospects row), judged against that manager.
            m['manager'] = ''
        if m['id'] == 'website_ready_email':
            m['own_mobile'] = s.get('mobile')
        m['where'] = 'Worker'
    return d.get('offer') or {}, d.get('messages') or [], d.get('errors') or {}


# ------------------------------------------------------------------------------------------------ the Mac half (a child process)
def render_mac(mac, now):
    """Runs this file again as a child (--mac-child) so the sockets it refuses and the temp folders it points the autopilot at
    never touch this process. Returns (messages, errors)."""
    with tempfile.TemporaryDirectory(prefix='smc-mac-') as td:
        env = {'PATH': '/usr/bin:/bin', 'HOME': td, 'TMPDIR': td + '/', 'LANG': 'en_AU.UTF-8', 'PYTHONDONTWRITEBYTECODE': '1',
               'VP_AUTOPILOT_ROOT': os.path.join(td, 'prospects'), 'VP_AUTOPILOT_ENV': os.path.join(td, 'env'),
               'VP_SOCIAL_PHOTOS': os.path.join(td, 'sp'), 'VP_FOLLOW_QUEUE': os.path.join(td, 'fq', 'q.csv'),
               'VP_INSTANTLY_JOBS': os.path.join(td, 'ij'), 'VP_AUTOPILOT_NO_SUPABASE': '1', 'AP_DIR': mac,
               'PYTHONUSERBASE': os.environ.get('PYTHONUSERBASE', '') or os.path.join(os.path.expanduser('~'), 'Library', 'Python', '%d.%d' % sys.version_info[:2])}
        os.makedirs(env['VP_AUTOPILOT_ROOT'])
        open(env['VP_AUTOPILOT_ENV'], 'w').close()
        r = subprocess.run([sys.executable, '-B', os.path.abspath(__file__), '--mac-child', mac, now.isoformat()], capture_output=True, text=True,
                           timeout=300, env=env, cwd=td)
    out = r.stdout.split('@@', 1)
    if len(out) != 2:
        return [], {'mac': 'the Mac renderer printed no answer: ' + (r.stdout + r.stderr)[-600:]}
    d = json.loads(out[1])
    return d['messages'], d['errors']


def mac_child(mac, when):
    def refuse(*a, **k):
        raise OSError('standing check: no network')
    socket.socket.connect = refuse
    socket.getaddrinfo = refuse
    socket.create_connection = refuse
    sys.dont_write_bytecode = True
    sys.path.insert(0, mac)
    now = datetime.datetime.fromisoformat(when)
    nowl = now.astimezone(BNE).replace(tzinfo=None)
    msgs, errs = [], {}

    def load(name, fname):
        spec = importlib.util.spec_from_file_location(name, os.path.join(mac, fname))
        mod = importlib.util.module_from_spec(spec)
        saved = sys.argv
        sys.argv = ['x']
        try:
            spec.loader.exec_module(mod)
        finally:
            sys.argv = saved
        return mod

    prospects_root = os.path.join(mac, 'prospects')
    # which old reminders are off (prospect_process.old_off reads the live switch file; no file = the old ones run)
    off = set()
    try:
        pp = load('pp_smc', 'prospect_process.py')
        off = set(pp.old_off(prospects_root))
    except Exception as x:
        pp = None
        errs['prospect_process'] = 'could not load: %s' % str(x)[:200]
    try:
        nd = load('nudge_smc', 'prospect_nudge.py')
        for s in SAMPLES:
            p = {'contact_name': s['first'] + ' Sample', 'name': s['venue'], 'stop_url': 'https://' + STOP_SAMPLE}
            msgs.append({'id': 'mac_welcome_text', 'sample': s['key'], 'channel': 'sms', 'text': nd.sms_text(p, 'signup'), 'with_email': True, 'venue': s['venue']})
            for kind in ('day3', 'day27'):
                if kind in off:
                    continue
                msgs.append({'id': 'mac_old_%s_text' % kind, 'sample': s['key'], 'channel': 'sms', 'text': nd.sms_text(p, kind), 'with_email': True,
                             'venue': s['venue'], 'expiry_ok': kind == 'day27', 'junk_rule': kind == 'day3', 'parts_rule': kind == 'day3'})
    except Exception as x:
        errs['prospect_nudge'] = 'could not render: %s' % str(x)[:300]
    if pp is not None:
        try:
            stop = 'https://' + STOP_SAMPLE
            for s in SAMPLES:
                end = (now + datetime.timedelta(days=6)).astimezone(datetime.timezone.utc)
                base = {'venue_id': 'v', 'name': s['venue'], 'contact_name': s['first'], 'state': 'NSW',
                        'first_signin_at': (now - datetime.timedelta(days=24)).astimezone(datetime.timezone.utc).isoformat(),
                        'free_month_ends_at': end.isoformat(), 'status': 'free_month'}
                q = {'first_name': s['first'], 'short_name': s['venue']}
                for mgr in (('Harry Finch', 'Harry'), ('Dean Tindale', 'Dean'), (pp.TEAM, pp.TEAM)):
                    for step in pp.STEPS:
                        for deal in ((None, 2.5) if step == 'save3' else (None,)):
                            row = dict(base, offer_rate=deal)
                            _sj, text, sms = pp.words(step, row, q, nowl, mgr, 3.0, stop)
                            dl = {'rate': '$2.50', 'standard': '$3.00'} if deal else None
                            manager = mgr[0] if mgr[0] != pp.TEAM else ''
                            msgs.append({'id': 'process_%s_email|%s' % (step + ('_deal' if deal else ''), ('team' if mgr[0] == pp.TEAM else mgr[1])), 'sample': s['key'], 'channel': 'email',
                                         'text': text.replace(pp.THREAD_LINK, 'https://' + LINK_SAMPLE), 'signer_rule': 'account_manager', 'manager': manager,
                                         'price_rule': 'deal' if deal else 'none', 'deal': dl, 'venue': s['venue']})
                            msgs.append({'id': 'process_%s_text|%s' % (step + ('_deal' if deal else ''), ('team' if mgr[0] == pp.TEAM else mgr[1])), 'sample': s['key'], 'channel': 'sms',
                                         'text': sms, 'with_email': step == 'day3', 'price_rule': 'deal' if deal else 'none', 'deal': dl, 'venue': s['venue']})
                            if mgr[0] != pp.TEAM:
                                subj, htext = pp.hello_words(step, row, q, nowl, mgr, 3.0)
                                msgs.append({'id': 'process_%s_hello|%s' % (step + ('_deal' if deal else ''), ('team' if mgr[0] == pp.TEAM else mgr[1])), 'sample': s['key'], 'channel': 'email',
                                             'subject': subj, 'text': htext.replace('{stop}', stop), 'signer_rule': 'account_manager', 'manager': manager,
                                             'price_rule': 'deal' if deal else 'none', 'deal': dl, 'venue': s['venue']})
        except Exception as x:
            errs['prospect_process'] = 'could not render: %s' % str(x)[:300]
    try:
        ap = load('ap_smc', 'prospect-autopilot.py')
        ap.log = lambda *a, **k: None
        for box, name in (('harry@getvenueplay.com.au', 'Harry Finch'), ('dean@getvenueplay.com.au', 'Dean Tindale')):
            s = SAMPLES[0]
            p = {'first_name': s['first'], 'company': s['venue'], 'short_name': s['venue'], 'mailbox': box, 'source': 'instantly', 'state': 'NSW',
                 'players': 10, 'received': (now - datetime.timedelta(hours=1)).isoformat(), 'their_words': 'Yes please, sounds good.',
                 'reply_email': s['email'], 'entity_type': 'for_profit'}
            text = ap.draft_reply(p, {}, 0, reply_at=nowl)
            msgs.append({'id': 'instantly_reply|%s' % name.split()[0], 'sample': s['key'], 'channel': 'email', 'text': text.replace('[sign-in link]', 'https://' + LINK_SAMPLE),
                         'signer_rule': 'account_manager', 'manager': name, 'venue': s['venue']})
    except Exception as x:
        errs['prospect-autopilot'] = 'could not render the Instantly reply: %s' % str(x)[:300]
    try:
        # INBOX 1050: the code a Mac-made set-up sends the Worker (offer_now(offer_code_from_thread(...))): a reply to the 10 Nov
        # /offer-dec email, and a set-up with no offer link. The Worker's /founding answer is stubbed open for every code.
        ap._offer_open = lambda code: True
        ap.now_bne = lambda: nowl
        thread = [{'ue_type': 1, 'timestamp_email': '2026-11-10T09:00:00Z', 'body': {'text': 'venueplay.com.au/offer-dec'}}]
        for tag, code0 in (('offer_dec_link', ap.offer_code_from_thread(thread)), ('no_link', None)):
            msgs.append({'id': 'mac_setup_code|%s' % tag, 'sample': '-', 'channel': 'setup', 'code': (ap.offer_now(code0) or {}).get('code'), 'text': ''})
    except Exception as x:
        errs['prospect-autopilot offer'] = 'could not work out the set-up offer code: %s' % str(x)[:300]
    for m in msgs:
        m['where'] = 'Mac'
    print('@@' + json.dumps({'messages': msgs, 'errors': errs}))
    return 0


# ------------------------------------------------------------------------------------------------ the table
def verdict(m):
    if not m['reasons']:
        return 'PASS'
    if m.get('known_open'):
        k = m['known_open']
        return 'KNOWN-OPEN: %s (listed %s by %s: %s)' % ('; '.join(m['reasons']), k['date'], k['owner'], k['name'])
    return 'FAIL: ' + '; '.join(m['reasons'])


# ------------------------------------------------------------------------------------------------ known open (review MUST 1)
KNOWN_OPEN_FILE = 'standing-check-known-open.json'


def load_known_open(path):
    """[{id, reason, name, date, owner}] from the file main / Dean fill (empty by default). A missing file = none. A bad entry
    raises: a known-open list nobody can read must never quietly excuse a failure."""
    if not path or not os.path.isfile(path):
        return []
    d = json.load(open(path))
    rows = d.get('known_open') if isinstance(d, dict) else d
    out = []
    for i, r in enumerate(rows or []):
        miss = [k for k in ('id', 'reason', 'name', 'date', 'owner') if not str((r or {}).get(k) or '').strip()]
        if miss or not re.match(r'^\d{4}-\d\d-\d\d$', str(r.get('date'))):
            raise ValueError('%s entry %d needs id, reason, name, date (YYYY-MM-DD) and owner (missing: %s)' % (os.path.basename(path), i + 1, ', '.join(miss) or 'date form'))
        out.append(r)
    return out


def known_open_for(m, known):
    """The entry that excuses EVERY reason of this message (same id; each reason contains that entry's reason words), or None."""
    rows = [k for k in known if k['id'] == m['id']]
    if not rows or not m['reasons']:
        return None
    for why in m['reasons']:
        if not any(k['reason'] in why for k in rows):
            return None
    return rows[0]


def offer_calendar_code(mac, when):
    """The Mac's offer-lists/offer-calendar.json: the last row whose 'from' has come (the ramp-new-leads.py rule), or None."""
    try:
        offers = json.load(open(os.path.join(mac, 'offer-lists', 'offer-calendar.json'))).get('offers') or []
    except (OSError, ValueError):
        return None
    day = when.astimezone(BNE).date()
    past = [o for o in offers if datetime.date.fromisoformat(o['from']) <= day]
    return ('OFFER-%s-%d' % (past[-1]['key'].upper(), int(past[-1]['ym'][:4]))) if past else None


def table(offer, rows):
    out = ['THE STANDING MESSAGE CHECK, %s Brisbane' % rows['when'],
           'offer in force: %s, sign in by %s  (from %s)' % (offer.get('code') or 'none', offer.get('day') or '-', offer.get('source') or '?'), '']
    hdr = ('message', 'sample', 'where', 'chan', 'offer date', 'price', 'signer', 'junk', 'sms', 'verdict')
    out.append(' | '.join(hdr))
    for m in rows['messages']:
        f = m['found']
        out.append(' | '.join([m['id'], m.get('sample', ''), m.get('where', ''), m.get('channel', ''), ', '.join(f.get('offer_dates') or []) or '-',
                               ', '.join(f.get('prices') or []) or '-', f.get('signer', '-'), f.get('junk', '-'), f.get('sms', '-'),
                               verdict(m)]))
    return out


def run(tree, mac, when, extra_files, json_out, known_open=None):
    known = load_known_open(known_open if known_open is not None else os.path.join(tree, 'tools', KNOWN_OPEN_FILE))
    offer, wmsgs, werrs = render_worker(tree, when)
    offer = dict(offer or {}, rate='$2.50', standard='$3.00')
    msgs, errs = list(wmsgs), dict(werrs)
    sources = {'vp-offer.js': offer.get('vp_offer')}
    if str(offer.get('source', '')).startswith('Worker'):
        sources['Worker'] = offer.get('code')
    if mac:
        sources['offer-calendar.json'] = offer_calendar_code(mac, when)
        if sources['offer-calendar.json'] is None:
            errs['offer-calendar.json'] = 'the Mac offer calendar could not be read (or has no row for today)'
    msgs.append({'id': 'offer_in_force_sources', 'sample': '-', 'channel': 'sources', 'sources': sources, 'text': '', 'where': 'check'})
    if mac:
        mm, me = render_mac(mac, when)
        msgs += mm
        errs.update(me)
    for f in extra_files:
        d = json.load(open(f))
        for m in (d.get('messages') if isinstance(d, dict) else d) or []:
            m.setdefault('where', os.path.basename(f))
            msgs.append(m)
    nfail = nknown = 0
    for m in msgs:
        m['found'], m['reasons'] = judge(m, offer)
        m['known_open'] = known_open_for(m, known)
        nknown += bool(m['known_open'])
        nfail += bool(m['reasons']) and not m['known_open']
    rows = {'when': when.strftime('%a %d %b %Y %H:%M'), 'messages': msgs}
    print('\n'.join(table(offer, rows)))
    for k, v in sorted(errs.items()):
        print('NOT RENDERED %s: %s' % (k, v))
    print('\n%d message(s): %d PASS, %d FAIL%s%s%s' % (len(msgs), len(msgs) - nfail - nknown, nfail, ('; %d KNOWN-OPEN (listed in %s)' % (nknown, KNOWN_OPEN_FILE)) if nknown else '',
                                                    ('; %d NOT RENDERED' % len(errs)) if errs else '',
                                                    '' if mac else '; Mac messages not in this run (no --mac)'))
    if json_out:
        json.dump({'offer': offer, 'messages': msgs, 'errors': errs, 'when': when.isoformat()}, open(json_out, 'w'), indent=1)
    return 1 if nfail else (3 if errs else 0)


def main(argv):
    a = list(argv[1:])
    if len(a) == 3 and a[0] == '--mac-child':
        return mac_child(a[1], a[2])
    opts = {'--tree': None, '--mac': None, '--date': None, '--json': None, '--known-open': None}
    extra = []
    while a:
        k = a.pop(0)
        if k in opts and a and not a[0].startswith('--'):
            opts[k] = a.pop(0)
        elif k == '--messages' and a:
            extra.append(a.pop(0))
        else:
            print(USAGE)
            return 2
    try:
        when = parse_when(opts['--date'])
    except ValueError as x:
        print(str(x))
        return 2
    tree = os.path.abspath(opts['--tree'] or os.path.dirname(HERE))
    mac = os.path.abspath(os.path.expanduser(opts['--mac'])) if opts['--mac'] else None
    try:
        return run(tree, mac, when, extra, opts['--json'], opts['--known-open'])
    except Exception as x:
        print('NOT RENDERED: %s' % str(x)[:600])
        return 3


if __name__ == '__main__':
    sys.exit(main(sys.argv))
