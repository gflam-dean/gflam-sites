#!/usr/bin/env python3
"""AUDIT A2: THE COPY LINT of what LIVE serves (audit plan AUDIT-PLAN-FINAL-4dec section 0 and the old plan's 2b / 2d rows that
say "lint A2"). Read only: GET, nothing else, ever.

    python3 tools/audit-a2-live-lint.py --dir venueplay                    the repo's own pages (no network at all)
    python3 tools/audit-a2-live-lint.py --dir SAVED --site partyplay       saved pages of the other site
    python3 tools/audit-a2-live-lint.py --urls FILE                        live pages, one URL a line (# comments)
    python3 tools/audit-a2-live-lint.py URL [URL ...]                      live pages named on the line
  options:
    --json OUT              also write every finding to OUT (rule, name, url, line, snippet, severity)
    --offer CODE            the offer in force (OFFER-JAN-2027); default: this tree's venueplay/app/vp-offer.js today
    --date YYYY-MM-DD       "today" for old dates and the offer in force (Brisbane); default the real date
    --allow FILE            the allow list (default tools/audit-a2-allow.json)
    --site venueplay|partyplay   which site's rules (default: from the host, or from the --dir name)
Anything else (-h and --help included) prints this and runs NOTHING (exit 2).
Exit 0 no MUST; 1 any MUST; 2 bad arguments or a refused URL (nothing fetched); 3 a page could not be read (never a pass).

LIVE SAFETY (every one is code below, and the test proves each):
  hosts       ONLY venueplay.com.au, www.venueplay.com.au, api.venueplay.com.au, partyplay.com.au, www.partyplay.com.au, https
              only. Any other host, an IP, a port, a user:password@ or http:// stops the run BEFORE the first request (exit 2).
  routes      token routes are refused the same way: /s/ /c/ /go/ /stop/ /unsubscribe /cancel /add-card /join /r/ and any
              query string carrying t= / token= / f= (a link out of a venue's email is theirs, never ours to open).
  requests    GET only; 10 s timeout; User-Agent "venueplay-audit"; no cookies, no Authorization, no body; at most
              1 request a second (redirects count); a redirect is followed only to an allowed host and route, at most 5.
  --dir       reads files; the network is never touched (the run refuses every socket while it reads).

THE RULES (memory files named in the old plan's 2b table; each finding says which):
  R1  MUST    "VenuePlay" / "Venueplay" / "VENUEPLAY" in text a person reads (the name is lowercase venueplay)
  R2  MUST    an em dash or en dash in text a person reads
  R3  MUST    a phone number other than 07 5228 3667 anywhere; 07 5228 3667 on a public page (before sign-in)
              (EYES on /app/ pages: the number must show only after a venue signs in)
  R4  SHOULD  a support line that is not the one wording "Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm
              (Brisbane time)."; MUST when a message carries the number more than once (A8)
  R5  MUST    a .dev / workers.dev / pages.dev link or address
  R6  SHOULD  games named out of order in one sentence (trivia, musical bingo, bingo, raffles)
  R7  MUST    an offer price ($2.50, $2.30, $75) off the offer link; any price on the home page that is not a standard price;
              SHOULD: a $ figure that is on no list (standard, offer, or the page's own allow list)
  R8  MUST    a "sign in by <day>" / "the <Month> offer" that is not the offer in force; an ended offer code shown;
              state wording on an offer ("NSW offer", "Queensland venues get")
              SHOULD: a link to an /offer-<month> page that is not the month in force
  R9  EYES    musical bingo in a sentence with gaming words (permit, licence, gaming, 18+, paper only...);
              SHOULD: "music" on its own as a game ("music nights", "trivia, music and draws")
  R11 MUST    "Gflam" in a message; SHOULD on a venueplay page
  R12 MUST    "roster" in text a person reads; "the ACT"
  R16 SHOULD  status chatter ("Connected", "Connecting", "You're online", "All systems")
  R17 SHOULD  "coming soon", "expires" / "expiry" (except the approved "expires in 3 days"), "90 days", "new!", a month and year
              that has passed
  R22 MUST    a test venue name on a public page (Test Alpha / Bravo / Charlie, the sample venues)
NOT HERE (eyes or another script): R10 music licensing, R13 to R15 and R24 (A3/A4/A5 in Chrome), R18 send windows (code
read), R19 to R21 and R25 (eyes), R23 links (A1 / check-links.py), R26 (release-check isolation sections).
WHAT A STATIC READ CANNOT SEE: text that JavaScript writes after the page loads (counts, prices from vp-offer.js, the help
desk, anything behind sign-in). Those need eyes: builds/row-audit-tools-4dec.md says which rules.
"""
import datetime, html, html.parser, importlib.util, json, os, re, socket, subprocess, sys, tempfile, time, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
TREE = os.path.dirname(HERE)
JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc'
BNE = datetime.timezone(datetime.timedelta(hours=10))
USAGE = __doc__.split('LIVE SAFETY')[0]
UA = 'venueplay-audit'
TIMEOUT = 10
ALLOWED_HOSTS = ('venueplay.com.au', 'www.venueplay.com.au', 'api.venueplay.com.au', 'partyplay.com.au', 'www.partyplay.com.au')
TOKEN_PATHS = re.compile(r'^/(?:s|c|go|stop|r|join)(?:/|$)|^/(?:unsubscribe|cancel|add-card)(?:[/.?]|$)', re.I)
TOKEN_QUERY = re.compile(r'(?:^|&)(?:t|token|f|k|code|key|sig)=', re.I)
MAX_BYTES = 5 * 1024 * 1024
SUPPORT = '07 5228 3667'
HELP_LINE = 'Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).'
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
MON3 = [m[:3].lower() for m in MONTHS]


def _load_smc():
    """The standing message check's patterns (offer dates, phone numbers, prices): ONE copy of each, shared."""
    spec = importlib.util.spec_from_file_location('smc_for_a2', os.path.join(HERE, 'standing-message-check.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


SMC = _load_smc()
PHONE_RX = SMC.PHONE_RX
PRICE_RX = SMC.PRICE_RX
OFFER_DATE_RXS = SMC.OFFER_DATE_RXS
OFFER_MONTH_RX = SMC.OFFER_MONTH_RX


# ------------------------------------------------------------------------------------------------ text a person reads
BLOCK = set('p div li ul ol h1 h2 h3 h4 h5 h6 td th tr table section header footer nav main aside article button label option '
            'select title br hr form summary details figcaption blockquote dt dd dl fieldset legend body html head'.split())
SKIP = {'script', 'style', 'template', 'svg'}
READ_ATTRS = ('alt', 'title', 'placeholder', 'aria-label')


# Text that JavaScript writes (an error line, a price from a script): the prose-shaped string literals of an inline script.
# Read as kind 'script': the rules judge them like page text, the snippet starts "[script]" so main knows it may not show.
def js_strings(code):
    """[(offset, text)] of the string literals in a script, comments skipped (an apostrophe in a comment never starts a
    string). Template literals are read up to their first ${."""
    out, i, n = [], 0, len(code)
    while i < n:
        c = code[i]
        if c == '/' and code[i + 1:i + 2] == '/':
            j = code.find('\n', i)
            i = n if j < 0 else j
        elif c == '/' and code[i + 1:i + 2] == '*':
            j = code.find('*/', i + 2)
            i = n if j < 0 else j + 2
        elif c in '"\'`':
            j, buf = i + 1, []
            while j < n and code[j] != c and not (c != '`' and code[j] == '\n'):
                if code[j] == '\\':
                    buf.append(code[j:j + 2])
                    j += 2
                    continue
                if c == '`' and code[j:j + 2] == '${':
                    break
                buf.append(code[j])
                j += 1
            out.append((i, ''.join(buf)))
            if c == '`' and code[j:j + 2] == '${':
                j = code.find('`', j)
                j = n if j < 0 else j
            i = j + 1
        else:
            i += 1
    return out


PROSE = re.compile(r'[A-Za-z]{2,}[,.!?]? [A-Za-z$0-9]{2,}')
CODEY = re.compile(r'[<>{}=;]|^\s*(?:\.|#)[\w-]|\b(?:function|return|var|const|let|document|window|querySelector)\b|[a-z][A-Z]\w*\(')


class Visible(html.parser.HTMLParser):
    """Segments of text a person reads, each with the line it starts on: [(line, text, kind)] where kind is 'text', 'attr'
    (alt / title / placeholder / aria-label / meta description / a button's value) or 'href' (a link or source address)."""

    def __init__(self, scripts=True):
        super().__init__(convert_charrefs=True)
        self.segs, self.buf, self.buf_line, self.skip = [], [], None, 0
        self.scripts, self.in_script = scripts, False

    def flush(self):
        t = re.sub(r'\s+', ' ', ''.join(self.buf)).strip()
        if t:
            self.segs.append((self.buf_line, t, 'text'))
        self.buf, self.buf_line = [], None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        line = self.getpos()[0]
        if tag in SKIP:
            self.skip += 1
            self.in_script = tag == 'script' and (a.get('type') or 'text/javascript').endswith('javascript')
            return
        if tag in BLOCK:
            self.flush()
        for k in READ_ATTRS:
            if a.get(k):
                self.segs.append((line, a[k].strip(), 'attr'))
        if tag == 'meta' and (a.get('name') or a.get('property') or '').lower() in ('description', 'og:title', 'og:description', 'twitter:title', 'twitter:description'):
            self.segs.append((line, (a.get('content') or '').strip(), 'attr'))
        if tag == 'input' and (a.get('type') or '').lower() in ('submit', 'button') and a.get('value'):
            self.segs.append((line, a['value'].strip(), 'attr'))
        for k in ('href', 'src', 'action'):
            if a.get(k):
                self.segs.append((line, a[k].strip(), 'href'))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag in SKIP:
            self.skip -= 1

    def handle_endtag(self, tag):
        if tag in SKIP:
            self.skip = max(0, self.skip - 1)
            self.in_script = False
            return
        if tag in BLOCK:
            self.flush()

    def handle_data(self, data):
        if self.skip:
            if self.in_script and self.scripts:
                line0 = self.getpos()[0]
                for at, t in js_strings(data):
                    if PROSE.search(t) and not CODEY.search(t):
                        self.segs.append((line0 + data.count('\n', 0, at), '[script] ' + t.replace('\\n', ' '), 'script'))
            return
        if self.buf_line is None and data.strip():
            self.buf_line = self.getpos()[0] + data[:len(data) - len(data.lstrip())].count('\n')
        self.buf.append(data)

    def close(self):
        super().close()
        self.flush()


def page_segments(text):
    p = Visible()
    p.feed(text)
    p.close()
    return p.segs


def message_segments(text):
    """A message (email text or SMS): one segment a paragraph, with the line it starts on."""
    segs, buf, start = [], [], None
    for i, l in enumerate((text or '').replace('\r', '').split('\n'), 1):
        if l.strip():
            if start is None:
                start = i
            buf.append(l.strip())
        elif buf:
            segs.append((start, ' '.join(buf), 'text'))
            buf, start = [], None
    if buf:
        segs.append((start, ' '.join(buf), 'text'))
    for m in re.finditer(r'https?://[^\s)>\]"]+', text or ''):
        segs.append((text.count('\n', 0, m.start()) + 1, m.group(0), 'href'))
    return segs


# ------------------------------------------------------------------------------------------------ the rules
def snip(s, i=0, j=None, width=90):
    pre = '[script] ' if s.startswith('[script] ') else ''
    a = max(len(pre), i - 35)
    out = s[a:a + width]
    return pre + ('...' if a > len(pre) else '') + out + ('...' if a + width < len(s) else '')


def _words(segs):
    return [(l, t) for l, t, k in segs if k in ('text', 'attr', 'script')]


def r1_name(ctx, segs):
    out = []
    for l, t in _words(segs):
        for m in re.finditer(r'(?<![\w@/.-])(VenuePlay|Venueplay|VENUEPLAY|Venue Play)(?![\w.-]*\.(?:com|au)\b)', t):
            out.append((l, snip(t, m.start()), None, 'the name is lowercase "venueplay"'))
    return out


DASHES = re.compile('[\u2014\u2013]')


def r2_dash(ctx, segs):
    return [(l, snip(t, m.start()), None, 'a long dash') for l, t in _words(segs) for m in [DASHES.search(t)] if m]


SAMPLE_NUMBERS = {'0400000000', '0412345678'}    # the form placeholders ("e.g. 0412 345 678"): nobody's number


def r3_phone(ctx, segs):
    out = []
    own = re.sub(r'\D', '', ctx.get('own_mobile') or '')
    for l, t, k in segs:
        if k == 'href' and not t.lower().startswith('tel:'):
            continue
        for m in PHONE_RX.finditer(t.replace('tel:+61', 'tel:0').replace('tel:', ' ')):
            d = re.sub(r'\D', '', m.group(0))
            if d.startswith('61'):
                d = '0' + d[2:]
            if d in SAMPLE_NUMBERS:
                continue
            if d == '0752283667':
                if ctx['kind'] == 'page' and ctx.get('public', True):
                    out.append((l, snip(t, m.start()), 'MUST', 'the support number on a public page (only after a venue signs in, and in emails)'))
                elif ctx['kind'] == 'page':
                    out.append((l, snip(t, m.start()), 'EYES', 'the support number in a signed-in page: check it shows only after sign-in'))
            elif d != own:
                out.append((l, snip(t, m.start()), 'MUST', 'the phone number %s (only %s)' % (m.group(0).strip(), SUPPORT)))
    return out


def r4_help_line(ctx, segs):
    out, n = [], 0
    words = _words(segs)
    whole = re.sub(r'\s+', ' ', ' '.join(t for _, t in words))    # a help line an email wraps over two paragraphs is still one
    for l, t in words:
        if '5228 3667' not in t and '52283667' not in t:
            continue
        n += t.count('5228 3667') + t.count('52283667')
        part_of_line = HELP_LINE in t or (t.replace('[script] ', '') in HELP_LINE and HELP_LINE in whole)
        if not part_of_line:
            out.append((l, snip(t, t.find('5228')), None, 'a support line that is not the one wording: "%s"' % HELP_LINE))
    if ctx['kind'] in ('email', 'sms') and n > 1:
        out.append((segs[0][0] if segs else 1, '%d times' % n, 'MUST', 'the support number %d times in one message (once)' % n))
    return out


DEV_RX = re.compile(r'(?i)\b[a-z0-9.-]+\.(?:workers\.dev|pages\.dev|dev)\b(?![\w-])')


def r5_dev(ctx, segs):
    return [(l, snip(t, m.start()), None, 'a .dev address customer-facing') for l, t, k in segs for m in [DEV_RX.search(t)] if m]


GAME_ORDER = [('trivia', re.compile(r'(?i)\btrivia\b')), ('musical bingo', re.compile(r'(?i)\bmusical bingo\b')),
              ('bingo', re.compile(r'(?i)(?<!musical )\bbingo\b')), ('raffles', re.compile(r'(?i)\braffles?\b'))]


LIST_GAP = re.compile(r'^[\s,;/]*(?:(?:and|or|&|then|plus|nights?|games?)[\s,;/]+)*$', re.I)


def game_runs(sent):
    """The games named as ONE list in a sentence ("trivia, musical bingo, bingo and raffles"): runs of game names with only
    commas, "and", "or", "then", "plus" between them. A sentence that names two games apart ("musical bingo is not bingo")
    is not a list."""
    hits = []
    for rank, (name, rx) in enumerate(GAME_ORDER):
        hits += [(m.start(), m.end(), rank, name) for m in rx.finditer(sent) if not re.search(r"(?i)\b(?:not|isn't|never)\s+$", sent[:m.start()])]
    hits.sort()
    runs, cur = [], []
    for h in hits:
        if cur and LIST_GAP.match(sent[cur[-1][1]:h[0]]):
            cur.append(h)
        else:
            if len(cur) >= 2:
                runs.append(cur)
            cur = [h]
    if len(cur) >= 2:
        runs.append(cur)
    return runs


def r6_order(ctx, segs):
    out = []
    for l, t in _words(segs):
        for sent in re.split(r'(?<=[.!?])\s+', t):
            for run in game_runs(sent):
                ranks = [r for _, _, r, _ in run]
                if ranks != sorted(ranks):
                    out.append((l, snip(sent, run[0][0]), None, 'games out of order: %s (trivia, musical bingo, bingo, raffles)' % ', '.join(n for _, _, _, n in run)))
    return out


STANDARD = {'$3', '$3.00', '$2.85', '$2', '$2.00', '$90'}     # standard per player, yearly, an extra player, 30 players a month
OFFER_PRICES = {'$2.50', '$2.30', '$75'}                      # the offer rate, its yearly rate, 30 players a month on it


def _price(s):
    v = float(s.replace('$', '').replace(',', '').strip())
    return ('$%d' % v) if v == int(v) and '.' not in s else '$%.2f' % v


def is_home(ctx):
    p = ctx.get('path') or ''
    return p in ('', '/', '/index.html', 'index.html')


def is_offer_page(ctx):
    p = (ctx.get('path') or '').lower()
    return bool(re.match(r'^/?(?:nsw(?:\.html)?|offer(?:-[a-z]+)?(?:\.html)?)/?$', p))


def r7_price(ctx, segs):
    if ctx['kind'] != 'page' or ctx.get('site') != 'venueplay' or not ctx.get('public', True):
        return []             # behind sign-in a $ figure is a prize example ("e.g. $50 bar tab"); messages: A8's price rule
    allow = set(ctx.get('allow_prices') or ())
    out = []
    for l, t in _words(segs):
        for m in PRICE_RX.finditer(t):
            p = _price(m.group(0))
            if p in allow:
                continue
            if p in OFFER_PRICES and not is_offer_page(ctx):
                out.append((l, snip(t, m.start()), 'MUST', 'the offer price %s off the offer link (offers live on the offer link only)' % p))
            elif is_home(ctx) and p not in STANDARD:
                out.append((l, snip(t, m.start()), 'MUST', 'price %s on the home page (standard prices only)' % p))
            elif p not in STANDARD and p not in OFFER_PRICES:
                out.append((l, snip(t, m.start()), 'SHOULD', 'price %s is on no list (standard, offer, or this page\'s allow list)' % p))
    return out


STATE_RX = re.compile(r'(?i)\b(?:NSW|QLD|VIC|WA|SA|TAS|NT|New South Wales|Queensland|Victoria|Tasmania|South Australia|Western Australia|Northern Territory)\b'
                      r'(?:\s+(?:venues?|pubs?|clubs?))?\s+(?:offer|deal|special|founding|pricing)\b'
                      r'|(?i:\b(?:offer|deal|special|pricing) (?:for|in) (?:NSW|QLD|VIC|WA|SA|TAS|NT|New South Wales|Queensland|Victoria|Tasmania)\b)')
CODE_RX = re.compile(r'\b(?:OFFER|NSW)-([A-Z]{3})-(20\d\d)\b')


def _ym(year, mon3):
    return (int(year), MON3.index(mon3.lower()) + 1) if mon3.lower() in MON3 else None


def r8_offer(ctx, segs):
    out = []
    offer = ctx.get('offer') or {}
    want_day, want_code = offer.get('day') or '', offer.get('code') or ''
    want_ym = (lambda m: _ym(m.group(2), m.group(1)) if m else None)(CODE_RX.search(want_code))
    for l, t, k in segs:
        if k == 'href':
            m = re.search(r'(?i)(?:^|/)offer-([a-z]{3})\b', urllib.parse.urlparse(t).path or '')
            if m and want_code and m.group(1).lower() in MON3 and m.group(1).upper() != want_code.split('-')[1]:
                out.append((l, t, 'SHOULD', 'a link to the %s offer page while %s is in force' % (m.group(1).lower(), want_code)))
            continue
        for rx in OFFER_DATE_RXS:
            for m in rx.finditer(t):
                d = '%d %s' % (int(m.group(1)), m.group(2).capitalize())
                if want_day and d != want_day:
                    sev = 'MUST' if re.search(r'(?i)offer|\$|rate|price|free month|lock', t) else 'SHOULD'
                    out.append((l, snip(t, m.start()), sev, 'offer date %s but the offer in force is %s (%s)' % (d, want_day, want_code)))
        for m in OFFER_MONTH_RX.finditer(t):
            if want_day and not want_day.endswith(' ' + m.group(1).capitalize()):
                out.append((l, snip(t, m.start()), 'MUST', 'names "the %s offer" but the offer in force is %s' % (m.group(1).capitalize(), want_code)))
        for m in CODE_RX.finditer(t):
            ym = _ym(m.group(2), m.group(1))
            if want_ym and ym and ym < want_ym:
                out.append((l, snip(t, m.start()), 'MUST', 'the ended offer code %s shown (in force: %s)' % (m.group(0), want_code)))
        m = STATE_RX.search(t)
        if m:
            out.append((l, snip(t, m.start()), 'MUST', 'state wording on an offer ("%s"): anyone with the link gets the offer' % m.group(0)))
    return out


GAMING = re.compile(r'(?i)\b(?:permit|licen[cs]e|gaming|gambling|18\+|paper(?: tickets?)? only|lottery|game of chance|OLGR|restricted|not allowed)\b')
MUSIC_ALONE = re.compile(r'(?i)\bmusic nights?\b|\btrivia,? music\b(?! bingo)|\bmusic and (?:draws|raffles|bingo)\b')


def r9_musical(ctx, segs):
    out = []
    for l, t in _words(segs):
        for sent in re.split(r'(?<=[.!?])\s+', t):
            if re.search(r'(?i)\bmusical bingo\b', sent) and GAMING.search(sent):
                out.append((l, snip(sent), 'EYES', 'musical bingo beside gaming words: musical bingo is NOT bingo (never a bingo rule)'))
        m = MUSIC_ALONE.search(t)
        if m:
            out.append((l, snip(t, m.start()), 'SHOULD', '"music" on its own as a game: say "musical bingo" in full'))
    return out


def r11_gflam(ctx, segs):
    # Pages carry "powered by Gflam" and "Built by Gflam Touring" on purpose; the rule is receipts, invoices and messages.
    if ctx['kind'] not in ('email', 'sms'):
        return []
    sev = 'MUST'
    return [(l, snip(t, m.start()), sev, '"Gflam" where the customer reads venueplay') for l, t in _words(segs) for m in [re.search(r'(?i)\bgflam\b', t)] if m]


def r12_terms(ctx, segs):
    out = []
    for l, t in _words(segs):
        for m in re.finditer(r'(?i)\brosters?\b', t):
            out.append((l, snip(t, m.start()), None, '"roster": it is "members list"'))
        for m in re.finditer(r'\b[Tt]he ACT\b', t):
            out.append((l, snip(t, m.start()), None, '"the ACT": write ACT'))
    return out


CHATTER_CASE = re.compile(r"\bConnected\b|\bConnecting\.\.\.")


def r16_chatter(ctx, segs):
    out = []
    for l, t in _words(segs):
        m = re.match(r"(?i)^(?:connected|connecting|online|you(?:'|\u2019)re online|all good|syncing|all systems (?:go|normal))\W*$", t) or CHATTER_CASE.search(t)
        if m:
            out.append((l, snip(t, m.start()), None, 'status chatter (only show errors)'))
    return out


def r17_stale(ctx, segs):
    out = []
    today = ctx.get('today') or datetime.datetime.now(BNE).date()
    for l, t in _words(segs):
        low = t.lower()
        for word, why in (('coming soon', '"coming soon"'), ('new!', '"new!"')):
            if word in low:
                out.append((l, snip(t, low.find(word)), None, why))
        lx = low.replace('expires in 3 days', '')
        m = re.search(r'\bexpir', lx)
        if m:
            out.append((l, snip(t, low.find('expir')), None, '"expires" wording'))
        m = re.search(r'\b90[ -]days?\b', low)
        if m:
            out.append((l, snip(t, m.start()), None, '"90 days"'))
        for m in re.finditer(r'\b(%s) (20\d\d)\b' % '|'.join(MONTHS), t):
            if re.search(r'(?i)(?:effective|changes on|updated|since|dated|\u00a9|copyright)\W*(?:date\W*)?(?:\d{1,2} )?$', t[:m.start()]):
                continue                  # a legal date (effective / changed / updated) is a record, not a stale promise
            if (int(m.group(2)), MONTHS.index(m.group(1)) + 1) < (today.year, today.month):
                out.append((l, snip(t, m.start()), None, 'a date that has passed (%s %s)' % (m.group(1), m.group(2))))
    return out


TEST_NAMES = re.compile(r'\b(?:Test (?:Alpha|Bravo|Charlie|Delta|Venue)|Lunatic Hotel|Maximilianjames|Sample Venue)\b')


def r22_test_names(ctx, segs):
    if ctx['kind'] != 'page' or not ctx.get('public', True):
        return []             # a rendered message carries the audit's own sample venue on purpose
    return [(l, snip(t, m.start()), None, 'a test venue name where a customer reads it') for l, t in _words(segs) for m in [TEST_NAMES.search(t)] if m]


RULES = [
    {'id': 'R1', 'name': 'venueplay-name-lowercase', 'severity': 'MUST', 'fn': r1_name},
    {'id': 'R2', 'name': 'no-em-dashes', 'severity': 'MUST', 'fn': r2_dash},
    {'id': 'R3', 'name': 'support-phone-only-behind-sign-in', 'severity': 'MUST', 'fn': r3_phone},
    {'id': 'R4', 'name': 'one-help-line', 'severity': 'SHOULD', 'fn': r4_help_line},
    {'id': 'R5', 'name': 'no-dev-links', 'severity': 'MUST', 'fn': r5_dev},
    {'id': 'R6', 'name': 'game-order', 'severity': 'SHOULD', 'fn': r6_order},
    {'id': 'R7', 'name': 'price-rules', 'severity': 'MUST', 'fn': r7_price},
    {'id': 'R8', 'name': 'offer-in-force', 'severity': 'MUST', 'fn': r8_offer},
    {'id': 'R9', 'name': 'musical-bingo-not-bingo', 'severity': 'EYES', 'fn': r9_musical},
    {'id': 'R11', 'name': 'no-gflam', 'severity': 'MUST', 'fn': r11_gflam},
    {'id': 'R12', 'name': 'members-list-and-ACT', 'severity': 'MUST', 'fn': r12_terms},
    {'id': 'R16', 'name': 'only-show-errors', 'severity': 'SHOULD', 'fn': r16_chatter},
    {'id': 'R17', 'name': 'no-stale-words', 'severity': 'SHOULD', 'fn': r17_stale},
    {'id': 'R22', 'name': 'no-test-venue-names', 'severity': 'MUST', 'fn': r22_test_names},
]
SEV_ORDER = {'MUST': 0, 'SHOULD': 1, 'EYES': 2}


def lint_segments(segs, ctx, where):
    """Every rule over the segments. ctx: kind ('page' / 'email' / 'sms'), site, path, public, offer, today, allow_prices,
    allow (rule id -> [snippet words that are allowed on this page, each with a reason in the allow file]), own_mobile."""
    found = []
    skip_words = ctx.get('allow') or {}
    for r in RULES:
        for line, snippet, sev, why in r['fn'](ctx, segs):
            if any(w and w in snippet for w in skip_words.get(r['id'], ())):
                continue
            found.append({'rule': r['id'], 'name': r['name'], 'url': where, 'line': line, 'snippet': snippet,
                          'severity': sev or r['severity'], 'why': why})
    return found


def lint_page(text, ctx, where):
    return lint_segments(page_segments(text), dict(ctx, kind='page'), where)


def lint_message(text, ctx, where):
    return lint_segments(message_segments(text), ctx, where)


# ------------------------------------------------------------------------------------------------ the allow list
def load_allow(path):
    """{"pages": {"<path>": {"prices": ["$5,000"], "rules": {"R3": ["words"]}, "why": "reason"}}}. Every entry needs a why."""
    if not path or not os.path.isfile(path):
        return {}
    d = json.load(open(path))
    pages = d.get('pages') or {}
    for k, v in pages.items():
        if not str((v or {}).get('why') or '').strip():
            raise ValueError('allow list entry %s has no "why"' % k)
    return pages


def ctx_for(path, site, allow, offer, today, public=None):
    p = '/' + path.lstrip('/')
    a = allow.get(p) or allow.get(p.lstrip('/')) or {}
    if public is None:
        public = not p.startswith('/app/')
    return {'site': site, 'path': p, 'public': public, 'offer': offer, 'today': today,
            'allow_prices': [_price(x) for x in a.get('prices') or []], 'allow': a.get('rules') or {}}


# ------------------------------------------------------------------------------------------------ the offer in force
# Runs under jsc (no network, no files but the one read): vp-offer.js is THIS repo's own file, evaluated the way
# tools/standing-message-render.js does it, so the offer in force is the site's own answer, never a copy of it.
OFFER_JS = r'''
var ARGS = arguments, w = {}; (function () { var window = w; eval(readFile(ARGS[0]).replace("typeof window !== 'undefined' ? window : this", 'w')); })();
var V = w.VPOffer, now = Number(ARGS[1]), code = null, day = '';
if (V && typeof V.inForce === 'function') code = V.inForce(now);
else if (V) { var k = V.forDate(now); if (k && V.SERVES && V.SERVES[k]) k = V.SERVES[k]; code = k ? V.OFFERS[k].code : null; }
for (var k2 in (V ? V.OFFERS : {})) if (V.OFFERS[k2].code === code && !V.OFFERS[k2].endsOn && !day) day = V.OFFERS[k2].day;
print('@@' + JSON.stringify({ code: code, day: day }));
'''


def offer_from_tree(tree, when):
    path = os.path.join(tree, 'venueplay', 'app', 'vp-offer.js')
    if not os.path.isfile(path) or not os.path.isfile(JSC):
        return {}
    with tempfile.TemporaryDirectory(prefix='a2-') as td:
        js = os.path.join(td, 'offer.js')
        open(js, 'w').write(OFFER_JS)
        r = subprocess.run([JSC, js, '--', path, str(int(when.timestamp() * 1000))], capture_output=True, text=True, timeout=60)
    out = r.stdout.split('@@', 1)
    return json.loads(out[1]) if len(out) == 2 else {}


def offer_from_code(code):
    m = CODE_RX.search(code or '')
    if not m:
        raise ValueError('--offer takes a code like OFFER-JAN-2027')
    y, mo = _ym(m.group(2), m.group(1))
    last = (datetime.date(y + (mo == 12), mo % 12 + 1, 1) - datetime.timedelta(days=1)).day
    return {'code': code, 'day': '%d %s' % (last, MONTHS[mo - 1])}


# ------------------------------------------------------------------------------------------------ live GETs (read only)
class Refused(Exception):
    pass


def check_url(url):
    """The URL, or Refused: an allowed host, https, no port / user, no token route."""
    u = urllib.parse.urlsplit(url)
    if u.scheme != 'https':
        raise Refused('%s: https only' % url)
    if u.username or u.password or u.port:
        raise Refused('%s: no user, password or port' % url)
    if (u.hostname or '').lower() not in ALLOWED_HOSTS:
        raise Refused('%s: host %s is not one of ours (%s)' % (url, u.hostname, ', '.join(ALLOWED_HOSTS)))
    if TOKEN_PATHS.search(u.path or '/') or TOKEN_QUERY.search(u.query or ''):
        raise Refused('%s: a token route (a venue\'s own link), never opened by the audit' % url)
    return url


class RateLimit:
    """At most one request every `gap` seconds (redirects included). clock / sleep are stand-ins in the test."""

    def __init__(self, gap=1.0, clock=time.monotonic, sleep=time.sleep):
        self.gap, self.clock, self.sleep, self.last = gap, clock, sleep, None

    def wait(self):
        if self.last is not None:
            left = self.gap - (self.clock() - self.last)
            if left > 0:
                self.sleep(left)
        self.last = self.clock()


def http_get(url):
    """ONE GET. No cookies, no auth, no body, no redirect following here (the caller checks each hop). (status, headers, text)."""
    import http.client
    u = urllib.parse.urlsplit(url)
    conn = http.client.HTTPSConnection(u.hostname, timeout=TIMEOUT)
    try:
        conn.request('GET', (u.path or '/') + ('?' + u.query if u.query else ''), headers={'User-Agent': UA, 'Accept': 'text/html,application/json,text/plain'})
        r = conn.getresponse()
        body = r.read(MAX_BYTES + 1)[:MAX_BYTES]
        return r.status, {k.lower(): v for k, v in r.getheaders()}, body.decode('utf-8', 'replace')
    finally:
        conn.close()


def fetch(url, limiter, getter=None):
    """GET with redirects followed only to allowed hosts and routes. (final_url, status, text, hops)."""
    getter = getter or http_get
    hops = []
    for _ in range(6):
        check_url(url)
        limiter.wait()
        status, headers, text = getter(url)
        if status in (301, 302, 303, 307, 308) and headers.get('location'):
            nxt = urllib.parse.urljoin(url, headers['location'])
            hops.append('%d %s' % (status, nxt))
            url = nxt
            continue
        return url, status, text, hops
    raise Refused('%s: more than 5 redirects' % url)


# ------------------------------------------------------------------------------------------------ no network for --dir
class NoNetwork:
    """While --dir reads files, every socket is refused (a rule that fetched something would fail loudly, never quietly)."""

    def __enter__(self):
        self.saved = (socket.socket.connect, socket.create_connection, socket.getaddrinfo)

        def refuse(*a, **k):
            raise OSError('audit A2 --dir: no network')
        socket.socket.connect = refuse
        socket.create_connection = refuse
        socket.getaddrinfo = refuse
        return self

    def __exit__(self, *a):
        socket.socket.connect, socket.create_connection, socket.getaddrinfo = self.saved


# ------------------------------------------------------------------------------------------------ runs
def site_of(host_or_dir):
    return 'partyplay' if 'partyplay' in (host_or_dir or '').lower() else 'venueplay'


def run_dir(d, site, allow, offer, today):
    findings, pages = [], 0
    with NoNetwork():
        for root, dirs, files in os.walk(d):
            dirs[:] = sorted(x for x in dirs if not x.startswith('.') and x not in ('vendor', 'node_modules'))
            for f in sorted(files):
                if not f.endswith(('.html', '.htm')):
                    continue
                full = os.path.join(root, f)
                rel = os.path.relpath(full, d).replace(os.sep, '/')
                pages += 1
                findings += lint_page(open(full, encoding='utf-8', errors='replace').read(), ctx_for(rel, site, allow, offer, today), rel)
    return findings, pages, []


def run_urls(urls, allow, offer, today, limiter=None, getter=None, site=None):
    for u in urls:
        check_url(u)                      # every URL is checked before the FIRST request
    limiter = limiter or RateLimit()
    findings, errors = [], []
    for u in urls:
        try:
            final, status, text, hops = fetch(u, limiter, getter)
        except Refused as x:
            errors.append('%s: refused: %s' % (u, x))
            continue
        except Exception as x:
            errors.append('%s: %s' % (u, str(x)[:200]))
            continue
        if status != 200:
            errors.append('%s: HTTP %d%s' % (u, status, (' after ' + ' -> '.join(hops)) if hops else ''))
            continue
        p = urllib.parse.urlsplit(final)
        s = site or site_of(p.hostname)
        ctx = ctx_for(p.path or '/', s, allow, offer, today)
        if p.hostname == 'api.venueplay.com.au' or text.lstrip()[:1] in '{[':
            findings += lint_message(_json_strings(text), dict(ctx, kind='page'), final)
        else:
            findings += lint_page(text, ctx, final)
    return findings, len(urls), errors


def _json_strings(text):
    """A JSON answer (the API's /help/config): every string in it, one a line, so the rules read the words it serves."""
    try:
        d = json.loads(text)
    except ValueError:
        return text
    out = []

    def walk(x):
        if isinstance(x, str):
            out.append(x)
        elif isinstance(x, dict):
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(d)
    return '\n\n'.join(out)


def report(findings, pages, errors, offer, json_out, label):
    findings.sort(key=lambda f: (SEV_ORDER.get(f['severity'], 9), f['rule'], f['url'], f['line']))
    print('AUDIT A2 COPY LINT, %s: %d page(s); offer in force %s (%s)' % (label, pages, offer.get('code') or 'unknown', offer.get('day') or '-'))
    print('severity | rule | name | where:line | snippet | why')
    for f in findings:
        print('%s | %s | %s | %s:%s | %s | %s' % (f['severity'], f['rule'], f['name'], f['url'], f['line'], f['snippet'].replace('|', '/'), f['why']))
    for e in errors:
        print('NOT READ %s' % e)
    n = {s: sum(1 for f in findings if f['severity'] == s) for s in SEV_ORDER}
    print('\n%d finding(s): %d MUST, %d SHOULD, %d EYES; %d page(s) not read' % (len(findings), n['MUST'], n['SHOULD'], n['EYES'], len(errors)))
    if json_out:
        json.dump({'offer': offer, 'pages': pages, 'findings': findings, 'not_read': errors}, open(json_out, 'w'), indent=1)
    return 1 if n['MUST'] else (3 if errors else 0)


def parse_args(argv):
    a = list(argv[1:])
    o = {'dir': None, 'urls': None, 'json': None, 'offer': None, 'date': None, 'allow': None, 'site': None, 'list': []}
    while a:
        k = a.pop(0)
        if k in ('--dir', '--urls', '--json', '--offer', '--date', '--allow', '--site') and a and not a[0].startswith('-'):
            o[k[2:]] = a.pop(0)
        elif k.startswith('https://') or k.startswith('http://'):
            o['list'].append(k)
        else:
            return None
    if bool(o['dir']) == bool(o['urls'] or o['list']):
        return None
    if o['site'] not in (None, 'venueplay', 'partyplay'):
        return None
    return o


def main(argv, getter=None, limiter=None):
    o = parse_args(argv)
    if o is None:
        print(USAGE)
        return 2
    try:
        when = datetime.datetime.now(BNE) if not o['date'] else datetime.datetime.strptime(o['date'], '%Y-%m-%d').replace(hour=10, tzinfo=BNE)
        offer = offer_from_code(o['offer']) if o['offer'] else offer_from_tree(TREE, when)
        allow = load_allow(o['allow'] or os.path.join(HERE, 'audit-a2-allow.json'))
    except ValueError as x:
        print(str(x))
        return 2
    if o['dir']:
        d = os.path.abspath(os.path.expanduser(o['dir']))
        if not os.path.isdir(d):
            print('--dir %s is not a folder' % d)
            return 2
        findings, pages, errors = run_dir(d, o['site'] or site_of(d), allow, offer, when.date())
        return report(findings, pages, errors, offer, o['json'], d)
    urls = list(o['list'])
    if o['urls']:
        urls += [l.strip() for l in open(o['urls']) if l.strip() and not l.strip().startswith('#')]
    try:
        findings, pages, errors = run_urls(urls, allow, offer, when.date(), limiter, getter, o['site'])
    except Refused as x:
        print('REFUSED, nothing was fetched: %s' % x)
        return 2
    return report(findings, pages, errors, offer, o['json'], 'live, GET only')


if __name__ == '__main__':
    sys.exit(main(sys.argv))
