#!/usr/bin/env python3
"""AUDIT A8: THE MESSAGE VARIANTS CHECK (audit plan AUDIT-PLAN-FINAL-4dec, the old plan's "A8 variants list" for R4 and the
2d A8 row's help-line wording count). Offline: it sends nothing, reads no database and opens no network connection.

It renders the automatic venue messages of a repo tree ACROSS A MATRIX of variants and judges every rendered body twice:
by the standing message check's rules (tools/standing-message-check.py judge(): offer date, price, signer, junk line, SMS
parts, house lints) and by audit A2's copy rules (tools/audit-a2-live-lint.py: R1 to R22 as they apply to a message), plus
the three message rules below. ONE copy of every rule: this file only adds the matrix and the three rules.

    python3 tools/audit-a8-message-variants.py                    this tree, today (Brisbane)
    python3 tools/audit-a8-message-variants.py --date 2026-12-31  another day (the clocks below are built around it)
    python3 tools/audit-a8-message-variants.py --tree DIR         another repo tree (a `git archive` of the live commit)
    python3 tools/audit-a8-message-variants.py --mac DIR          also the Mac's texts and emails (a copy of ~/venue-enrich)
    python3 tools/audit-a8-message-variants.py --json OUT         also write every message, variant and finding to OUT
Anything else (-h and --help included) prints this and runs NOTHING (exit 2).
Exit 0 no MUST; 1 any MUST; 2 bad arguments; 3 something could not be rendered (that is never a pass).

THE MATRIX
  clock        Brisbane 10:00 on the day; 23:30 Brisbane on the month's last day (00:30 the 1st in Sydney in summer); 01:30
               Brisbane on the 1st (23:30 the last day in Perth). The Worker reads one clock, so these are the three moments a
               venue in each zone can be told a different month: the table shows what each one is told.
  manager      account manager present (Harry Finch, Kayla Prentice) and absent (no sender: "the venueplay team" signs)
  deal         no deal and on a deal ($2.50): the card reminders, save3 (Mac)
  billing      venue-billed (welcome.html, welcome-hq.html, upcoming-payment.html, venue-onboarding.html), group-billed
               (welcome-group.html, upcoming-payment-group.html) and host-billed (welcome-host.html): these are TEMPLATES
               filled with sample words (the Worker's own fill is not run for them: said in every row)
  switches     the env names each rendered Worker function reads are listed at the end: a switch that changes message
               words would show there (on the Tuesday tree: none). The Mac's old reminders follow its live switch file.
THE THREE MESSAGE RULES (on top of the standing check and A2)
  A8-HELP  MUST  the support number more than once in one message; SHOULD a support line that is not the one wording
                 (this is A2's R4 run on a message)
  A8-HI    MUST  a text to a venue that does not open "Hi <first name>," ; SHOULD an email that does not
  A8-SIGN  MUST  a sign-off naming Dean when Dean is not that venue's account manager ("the venueplay team" or the manager)
NOT RENDERED (said at the end of every run, never silent): every Worker function that hands Resend or the SMS gateway a
message and is not rendered here, found by reading the Worker, so a new sender shows up on its own.
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import datetime, importlib.util, json, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
BNE = datetime.timezone(datetime.timedelta(hours=10))
USAGE = __doc__.split('THE MATRIX')[0]


def _load(name, fname):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, fname))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


SMC = _load('smc_for_a8', 'standing-message-check.py')
A2 = _load('a2_for_a8', 'audit-a2-live-lint.py')

MANAGERS_PRESENT = [('typical', 'Harry Finch', 'harry@venueplay.com.au'), ('worst', 'Kayla Prentice', 'kayla@venueplay.com.au')]
TEMPLATES = {   # template -> (billing variant, the Worker function that fills it)
    'welcome.html': ('venue-billed', 'vpaFireWelcome'), 'welcome-hq.html': ('venue-billed', 'vpaFireHqWelcome'),
    'upcoming-payment.html': ('venue-billed', 'vpaFireUpcomingEmail'), 'venue-onboarding.html': ('venue-billed', 'vpbFireVenueOnboarding'),
    'welcome-group.html': ('group-billed', 'vpaFireWelcome'), 'upcoming-payment-group.html': ('group-billed', 'vpaFireUpcomingEmail'),
    'welcome-host.html': ('host-billed', 'vhsAccountReady'),
}
# Rendered for real by tools/standing-message-render.js (the Worker's own code under jsc), so not template-filled here.
RENDERED_BY_WORKER = {'vpaFireProspectWelcome', 'vpsAccountReady', 'vpaSigninTextSend', 'vpaProspectReminderSweep', 'vpaProspectReminderText',
                      'vpaSendSigninLink', 'vpaTrialEndNoteSweep', 'vpaProspectCancel'}
RENDER_FUNCS = ['vpaProspectSetUp', 'vpaFireProspectWelcome', 'vpsRenderReady', 'vpsReadyText', 'vpaSigninTextBody', 'vpaRenderProspectReminder',
                'vpaReminderSmsText', 'vpaSendSigninLink', 'vpaRenderTrialEndNote', 'vpaTrialCancelText', 'vpaTrialCancelledText']
FILL = {'venue_name': 'Lunatic Hotel & Motel', 'business_name': 'Nicole Sample Entertainment', 'first_name': 'Nicole', 'greeting': 'Hi Nicole,',
        'support_phone': '07 5228 3667', 'support_tel': 'tel:+61752283667', 'support_email': 'support@venueplay.com.au',
        'player_count': '30', 'total_players': '60', 'payment_total': '$180.00', 'player_rate': '$3.00', 'due_date': '1 February 2027',
        'first_charge_date': '1 February 2027', 'ends_on': '31 January', 'tv_code': 'ABC123', 'login_mobile': '0412 345 678',
        'signoff': 'Cheers,\nthe venueplay team', 'nobingo_places': 'SA, ACT and TAS'}


# ------------------------------------------------------------------------------------------------ the matrix
def clocks(day):
    """[(label, aware datetime)] for --date's day: Brisbane 10:00, and the two month-end moments."""
    first_next = (day.replace(day=1) + datetime.timedelta(days=32)).replace(day=1)
    last = first_next - datetime.timedelta(days=1)
    return [('Brisbane 10:00 %s' % day.isoformat(), datetime.datetime(day.year, day.month, day.day, 10, 0, tzinfo=BNE)),
            ('Sydney 00:30 %s (Brisbane 23:30 %s)' % (first_next.isoformat(), last.isoformat()), datetime.datetime(last.year, last.month, last.day, 23, 30, tzinfo=BNE)),
            ('Perth 23:30 %s (Brisbane 01:30 %s)' % (last.isoformat(), first_next.isoformat()), datetime.datetime(first_next.year, first_next.month, 1, 1, 30, tzinfo=BNE))]


def samples():
    """The standing check's two samples with their account manager, and the same two with none."""
    out = []
    for s in SMC.SAMPLES:
        out.append(dict(s, manager='present'))
        out.append(dict(s, key=s['key'] + '-nomgr', sender_name='', sender_email='', manager='absent'))
    return out


def render_worker(tree, when, smpls):
    """tools/standing-message-render.js on this tree, at this clock, for these samples (the standing check's own renderer)."""
    saved = SMC.SAMPLES
    SMC.SAMPLES = smpls
    try:
        offer, msgs, errs = SMC.render_worker(tree, when)
    finally:
        SMC.SAMPLES = saved
    by_key = {s['key']: s for s in smpls}
    # day3_hello_as_sent's body is written BY THE RENDERER with the sample's sender name (it stands in for the Mac's words,
    # which always carry the manager), so a no-manager copy of it judges the renderer, not the Worker: left out.
    msgs = [m for m in msgs if not (m['id'] == 'day3_hello_as_sent' and by_key.get(m.get('sample'), {}).get('manager') == 'absent')]
    for m in msgs:
        s = by_key.get(m.get('sample'), {})
        m['manager_variant'] = s.get('manager', '-')
        m['first'] = s.get('first', '')
        m['deal_variant'] = 'deal' if m.get('deal') else 'no deal'
    return offer, msgs, errs


def html_text(h):
    """An email template's words, one block a paragraph (what a person reads)."""
    return '\n\n'.join(t for l, t, k in A2.page_segments(h) if k in ('text', 'attr'))


def fill_templates(tree):
    msgs, errs = [], {}
    for name, (billing, fn) in sorted(TEMPLATES.items()):
        path = os.path.join(tree, 'venueplay', 'emails', name)
        try:
            h = open(path, encoding='utf-8').read()
        except OSError as x:
            errs['template ' + name] = str(x)
            continue
        filled = re.sub(r'\{\{\s*(\w+)\s*\}\}', lambda m: FILL.get(m.group(1)) or ('https://venueplay.com.au/sample' if m.group(1).endswith('_url') else 'Sample'), h)
        msgs.append({'id': 'template:' + name, 'sample': 'typical', 'channel': 'email', 'text': html_text(filled), 'html': filled, 'where': 'template (%s fills it; sample words here)' % fn,
                     'billing_variant': billing, 'manager_variant': '-', 'deal_variant': '-', 'first': 'Nicole', 'signer_rule': 'skip', 'price_rule': 'skip-template',
                     'own_mobile': FILL['login_mobile']})
    return msgs, errs


# ------------------------------------------------------------------------------------------------ the three message rules
# A8-HI ALLOW, ONE text only (main 1131 on A8-5, 5 Dec 2026): website_ready_text opens "Welcome to venueplay! Your account
# for <venue> is ready." That opening is DEAN'S OWN wording from 6 Nov 2026 (builds/row-915-plan-27nov.md:15, item 9),
# pinned as DEAN_TEXT in tools/test-account-ready.js:152, so A8-HI does not ask it to open "Hi <first name>,". Narrow on
# purpose: the message id AND the text channel AND Dean's exact opening must all hold. The same words under any other id,
# or this text with any other opening, are judged as before; no other rule is touched.
A8_HI_ALLOW = {'website_ready_text': re.compile(r"^Welcome to venueplay! Your account for \S.*? is ready\. ")}


def a8_rules(m):
    out = []
    text = (m.get('text') or '').strip()
    first = m.get('first') or ''
    if m.get('channel') in ('sms', 'email') and first and not m['id'].startswith('template:'):
        # the greeting: a text's first words; an email's first line that greets (a heading may sit above it)
        lines = [l.strip() for l in text.split('\n') if l.strip()]
        greet = lines[0] if m['channel'] == 'sms' else next((l for l in lines if re.match(r"(?i)^(?:hi|hello|hey|dear|g'day|good (?:morning|afternoon))\b", l)), '')
        allow = A8_HI_ALLOW.get(m['id']) if m['channel'] == 'sms' else None
        if not re.match(r'^Hi %s,' % re.escape(first), greet) and not (allow and allow.match(text)):
            out.append({'rule': 'A8-HI', 'severity': 'SHOULD', 'snippet': (greet or text)[:60].replace('\n', ' '),
                        'why': 'does not greet "Hi %s,"' % first})
    so = SMC.signoff(m.get('text') or '') if m.get('channel') == 'email' else None
    mgr = (m.get('manager') or '').strip()
    if so and any(re.search(r'\bDean\b', l) for l in so) and not mgr.startswith('Dean'):
        out.append({'rule': 'A8-SIGN', 'severity': 'MUST', 'snippet': ' / '.join(so), 'why': 'signed by Dean, who is not this venue\'s account manager'})
    return out


def judge_all(m, offer, today):
    """(smc_reasons, findings): the standing check's reasons (each a MUST) and A2's + A8's findings."""
    if m['channel'] in ('sources', 'setup'):
        return SMC.judge(m, offer)[1], []
    if m.get('price_rule') == 'skip-template':
        reasons = [r for r in SMC.judge(dict(m, price_rule='none', signer_rule='skip'), offer)[1] if not r.startswith('price ')]
    else:
        reasons = SMC.judge(m, offer)[1]
    kind = 'sms' if m['channel'] == 'sms' else ('email' if m['channel'] == 'email' else 'page')
    ctx = {'kind': kind, 'site': 'venueplay', 'path': '/message', 'public': False, 'offer': offer, 'today': today, 'own_mobile': m.get('own_mobile')}
    text = m['text'] if kind != 'sms' else SMC.fill_sms(m.get('text') or '')
    found = [dict(f, rule=f['rule']) for f in A2.lint_message(text, ctx, m['id']) if f['rule'] not in ('R7',)]
    found += a8_rules(m)
    return reasons, found


# ------------------------------------------------------------------------------------------------ what is not rendered
def senders_not_rendered(tree):
    """Every billing-Worker function that hands Resend or the SMS gateway a message, minus what this run renders."""
    path = os.path.join(tree, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')
    src = open(path, encoding='utf-8').read()
    fns = [(m.start(), m.group(2)) for m in re.finditer(r'^(async )?function (\w+)\s*\(', src, re.M)]
    found = set()
    for m in re.finditer(r"api\.resend\.com/emails['\"]|\bvpaSendEmail\(|\bvpaSendSms\(", src):
        before = [n for at, n in fns if at < m.start()]
        if before:
            found.add(before[-1])
    found -= {'vpaSendEmail', 'vpaSendSms'}
    templated = {fn for _, fn in TEMPLATES.values()}
    return sorted(found - RENDERED_BY_WORKER - templated), sorted(found & templated)


def switches_read(tree):
    """The env names the rendered Worker functions read (a switch that changes words would be here)."""
    src = open(os.path.join(tree, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), encoding='utf-8').read()
    out = {}
    for fn in RENDER_FUNCS:
        m = re.search(r'^(?:async )?function %s\s*\(' % fn, src, re.M)
        if not m:
            out[fn] = None
            continue
        end = src.find('\n}\n', m.start())
        out[fn] = sorted(set(re.findall(r'\benv\.([A-Z][A-Z0-9_]+)', src[m.start():end])))
    return out


# ------------------------------------------------------------------------------------------------ the run
def run(tree, mac, day, json_out):
    rows, errs, offers = [], {}, {}
    smpls = samples()
    for label, when in clocks(day):
        offer, msgs, e = render_worker(tree, when, smpls)
        offer = dict(offer or {}, rate='$2.50', standard='$3.00')
        offers[label] = offer
        errs.update({'%s | %s' % (label, k): v for k, v in (e or {}).items()})
        if mac:
            mm, me = SMC.render_mac(mac, when)
            for x in mm:
                x.setdefault('manager_variant', 'team' if x['id'].endswith('|team') else 'present')
                x.setdefault('deal_variant', 'deal' if '_deal' in x['id'] else 'no deal')
                x.setdefault('first', next((s['first'] for s in SMC.SAMPLES if s['key'] == x.get('sample')), ''))
            msgs += mm
            errs.update({'%s | mac %s' % (label, k): v for k, v in (me or {}).items()})
        for m in msgs:
            m['clock'] = label
            m.setdefault('billing_variant', '-')
            reasons, found = judge_all(m, offer, when.date())
            rows.append((m, reasons, found))
    tm, te = fill_templates(tree)
    errs.update(te)
    first_offer = offers[clocks(day)[0][0]]
    for m in tm:
        m['clock'] = '-'
        reasons, found = judge_all(m, first_offer, day)
        rows.append((m, reasons, found))
    not_rendered, templated = senders_not_rendered(tree)
    sw = switches_read(tree)
    return report(rows, errs, offers, not_rendered, templated, sw, json_out, mac)


def help_variants(msgs):
    """{wording carrying the support number: set of message ids}. The one help line is counted first (wrapped over two
    paragraphs or not), then every other sentence (or paragraph) that carries the number is a wording of its own."""
    out, PB = {}, '\u2029'
    ones = [(L, re.compile(r'[\s%s]+'.replace('%s', PB).join(re.escape(w) for w in L.split(' ')))) for L in (A2.HELP_LINE, A2.REPLY_LINE)]
    for m in msgs:
        text = re.sub(r'[ \t]*\n\s*\n\s*', ' %s ' % PB, (m.get('text') or '').strip())
        text = re.sub(r'[ \t\n]+', ' ', text)
        for L, one in ones:    # the reply line (emails, R4) is counted as one wording too, wrapped or not
            if one.search(text):
                out.setdefault(L, set()).add(m['id'])
                text = one.sub(' %s ' % PB, text)
        for sent in re.findall(r'[^.!?%s]*5228 ?3667[^.!?%s]*[.!?]?' % (PB, PB), text):
            out.setdefault(sent.strip(), set()).add(m['id'])
    return out


def report(rows, errs, offers, not_rendered, templated, sw, json_out, mac):
    print('AUDIT A8 MESSAGE VARIANTS')
    for label, o in offers.items():
        print('  clock %s: offer in force %s, sign in by %s (%s)' % (label, o.get('code') or 'none', o.get('day') or '-', o.get('source') or '?'))
    print('\nverdict | message | sample | manager | deal | billing | clock | where | chan | findings')
    nmust = nshould = 0
    out = []
    for m, reasons, found in rows:
        must = bool(reasons) or any(f['severity'] == 'MUST' for f in found)
        should = any(f['severity'] in ('SHOULD', 'EYES') for f in found)
        nmust += must
        nshould += (should and not must)
        words = ['standing check: ' + r for r in reasons] + ['%s %s: %s (%s)' % (f['severity'], f['rule'], f['why'], f['snippet'][:60]) for f in found]
        v = 'MUST' if must else ('SHOULD' if should else 'PASS')
        print(' | '.join([v, m['id'], m.get('sample', '-'), m.get('manager_variant', '-'), m.get('deal_variant', '-'), m.get('billing_variant', '-'),
                          m.get('clock', '-'), m.get('where', '-'), m.get('channel', '-'), '; '.join(words) or '-']))
        out.append({'id': m['id'], 'sample': m.get('sample'), 'manager': m.get('manager_variant'), 'deal': m.get('deal_variant'), 'billing': m.get('billing_variant'),
                    'clock': m.get('clock'), 'where': m.get('where'), 'channel': m.get('channel'), 'verdict': v, 'standing_check': reasons, 'findings': found,
                    'text': m.get('text', '')})
    for k, v in sorted(errs.items()):
        print('NOT RENDERED %s: %s' % (k, str(v)[:300]))
    variants = help_variants([m for m, _, _ in rows])
    print('\nHELP LINE WORDINGS (the old plan T3: one wording, once a message): %d wording(s)' % len(variants))
    for w, ids in sorted(variants.items(), key=lambda x: -len(x[1])):
        print('  %4d message(s)  %s%s' % (len(ids), w, '   <- THE ONE' if w == A2.HELP_LINE else '   <- emails only (R4)' if w == A2.REPLY_LINE else ''))
    print('\nNOT RENDERED, Worker senders this run does not render (%d): %s' % (len(not_rendered), ', '.join(not_rendered) or 'none'))
    print('TEMPLATE ONLY (sample words, not the Worker\'s fill): %s' % ', '.join(templated))
    reads = sorted(set(x for v in sw.values() if v for x in v))
    print('SWITCHES the rendered Worker functions read: %s' % (', '.join(reads) or 'none'))
    missing = [k for k, v in sw.items() if v is None]
    if missing:
        print('NOT FOUND in this Worker (renamed or gone): %s' % ', '.join(missing))
    print('\n%d message variant(s): %d MUST, %d SHOULD, %d PASS; %d not rendered%s' % (len(rows), nmust, nshould, len(rows) - nmust - nshould, len(errs),
                                                                                    '' if mac else '; Mac messages not in this run (no --mac)'))
    if json_out:
        json.dump({'offers': offers, 'messages': out, 'not_rendered': not_rendered, 'template_only': templated, 'switches': sw, 'errors': errs},
                  open(json_out, 'w'), indent=1)
    return 1 if nmust else (3 if errs or missing else 0)


def main(argv):
    a = list(argv[1:])
    o = {'--tree': None, '--mac': None, '--date': None, '--json': None}
    while a:
        k = a.pop(0)
        if k in o and a and not a[0].startswith('-'):
            o[k] = a.pop(0)
        else:
            print(USAGE)
            return 2
    try:
        day = datetime.date.fromisoformat(o['--date']) if o['--date'] else datetime.datetime.now(BNE).date()
    except ValueError:
        print('--date takes YYYY-MM-DD')
        return 2
    tree = os.path.abspath(o['--tree'] or os.path.dirname(HERE))
    mac = os.path.abspath(os.path.expanduser(o['--mac'])) if o['--mac'] else None
    try:
        return run(tree, mac, day, o['--json'])
    except Exception as x:
        print('NOT RENDERED: %s' % str(x)[:600])
        return 3


if __name__ == '__main__':
    sys.exit(main(sys.argv))
