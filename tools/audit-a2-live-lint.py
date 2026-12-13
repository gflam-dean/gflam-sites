#!/usr/bin/env python3
"""AUDIT A2: THE COPY LINT of what LIVE serves (audit plan AUDIT-PLAN-FINAL-4dec section 0 and the old plan's 2b / 2d rows that
say "lint A2"). Read only: GET, nothing else, ever.

    python3 tools/audit-a2-live-lint.py --dir venueplay                    the repo's own pages (no network at all)
    python3 tools/audit-a2-live-lint.py --dir SAVED --site partyplay       saved pages of the other site
    python3 tools/audit-a2-live-lint.py --urls FILE                        live pages, one URL a line (# comments)
    python3 tools/audit-a2-live-lint.py URL [URL ...]                      live pages named on the line
    python3 tools/audit-a2-live-lint.py --propose-urls OUT                 write a PROPOSED --urls list from this tree's pages
                                       and venueplay/_redirects (no network; refuses to write over any file, and never
                                       writes a file named audit-urls-4dec.txt: that list is main's)
  options:
    --json OUT              also write every finding to OUT (rule, name, url, line, snippet, severity)
    --offer CODE            the offer in force (OFFER-JAN-2027); default: this tree's venueplay/app/vp-offer.js today
    --date YYYY-MM-DD       "today" for old dates and the offer in force (Brisbane); default the real date
    --allow FILE            the allow list (default tools/audit-a2-allow.json)
    --site venueplay|partyplay   which site's rules (default: from the host, or from the --dir name)
Anything else (-h and --help included) prints this and runs NOTHING (exit 2).
Exit 0 no MUST; 1 any MUST (every page read); 2 bad arguments or a refused URL (nothing fetched); 3 a page could not be read
(never a pass); 4 a MUST AND a page not read (both: read the NOT READ section too).

LIVE SAFETY (every one is code below, and the test proves each):
  hosts       ONLY venueplay.com.au, www.venueplay.com.au, api.venueplay.com.au, partyplay.com.au, www.partyplay.com.au, https
              only. Any other host, an IP, a port, a user:password@ or http:// stops the run BEFORE the first request (exit 2).
  routes      token routes are refused the same way, AFTER the path is percent-decoded, its slashes collapsed and its ;params
              split off: /s/ /c/ /go/ /r/ /join first, /stop /prospect /unsubscribe /cancel /add-card anywhere, and t= token= f=
              k= code= key= sig= in the query or a ;param (a link out of a venue's email is theirs, never ours to open).
  requests    GET only; 10 s timeout; User-Agent "venueplay-audit"; no cookies, no Authorization, no body; at most
              1 request a second (redirects count); a redirect is followed only to an allowed host and route, at most 5.
  --dir       reads files; the network is never touched (the run refuses every socket while it reads).

THE RULES (memory files named in the old plan's 2b table; each finding says which):
  R1  MUST    any spelling but "venueplay" in text a person reads, an address in that text included ("VenuePlay.com.au")
  R2  MUST    an em or en dash between words in text a person reads (script escapes and &mdash; decoded; a lone dash
              in a table cell means "no value" and passes)
  R3  MUST    a phone number other than 07 5228 3667 anywhere ("(07) 5555 1234", "0413.345.678", "+61 (0) 4.." too);
              07 5228 3667 on a public page (before sign-in)
              (EYES on /app/ pages: the number must show only after a venue signs in)
  R4  SHOULD  a support line that is not the one wording "Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm
              (Brisbane time)."; MUST when a message carries the number more than once (A8). In an EMAIL the welcome foot's
              "Just reply here, or call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time)." passes too
              (INBOX 1113 (3); Tue 15 new-16): a reply to an email reaches the help desk. Never on a page or in a text.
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
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import datetime, html, html.parser, importlib.util, json, os, re, socket, subprocess, sys, tempfile, time, unicodedata, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
TREE = os.path.dirname(HERE)
JSC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jsc_sandbox.py')   # jsc under sandbox-exec: no file writes, no network (tools/jsc_sandbox.py, 5 Dec 2026)
BNE = datetime.timezone(datetime.timedelta(hours=10))
USAGE = __doc__.split('LIVE SAFETY')[0]
UA = 'venueplay-audit'
TIMEOUT = 10
ALLOWED_HOSTS = ('venueplay.com.au', 'www.venueplay.com.au', 'api.venueplay.com.au', 'partyplay.com.au', 'www.partyplay.com.au')
TOKEN_FIRST = {'s', 'c', 'go', 'r', 'join'}                                # /s/<token>: only as the first part of a path
TOKEN_ANY = {'stop', 'prospect', 'unsubscribe', 'cancel', 'add-card'}        # anywhere in a path (api /prospect/cancel, /x/stop/)
TOKEN_KEYS = {'t', 'token', 'f', 'k', 'code', 'key', 'sig'}
MAX_BYTES = 5 * 1024 * 1024
SUPPORT = '07 5228 3667'
HELP_LINE = 'Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).'
REPLY_LINE = 'Just reply here, or call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).'   # emails only (R4)
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
MON3 = [m[:3].lower() for m in MONTHS]


def _load_smc():
    """The standing message check's patterns (offer dates, phone numbers, prices): ONE copy of each, shared."""
    spec = importlib.util.spec_from_file_location('smc_for_a2', os.path.join(HERE, 'standing-message-check.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


SMC = _load_smc()
# Phone numbers: broader than the standing check's PHONE_RX (that file is not changed here): also "(07) 5555 1234",
# "0413.345.678" and "+61 (0) 413 345 678", which a person reads as a number just the same.
PHONE_RX = re.compile(r'(?<![\d/=?&])(?:(?:\+?61[ .-]?(?:\(0\)[ .-]?)?|0)[2-478]|\(0[2-478]\))(?:[ .-]?\d){8}(?!\d)'
                      r'|(?<!\d)1[38]00(?:[ .-]?\d){6}(?!\d)')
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


def js_text(raw):
    """A script string as a person would read it once written: \\u2014 / \\x97-style escapes and &mdash; entities decoded."""
    t = re.sub(r'\\u\{?([0-9a-fA-F]{4})\}?', lambda m: chr(int(m.group(1), 16)), raw)
    t = re.sub(r'\\x([0-9a-fA-F]{2})', lambda m: chr(int(m.group(1), 16)), t)
    t = t.replace('\\n', ' ').replace('\\t', ' ').replace("\\'", "'").replace('\\"', '"')
    return html.unescape(t)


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
        if tag in SKIP and a.get('src'):
            self.segs.append((line, a['src'].strip(), 'href'))       # <script src=...>: an address the page loads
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
            if a.get(k) and tag not in SKIP:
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
                for at, raw in js_strings(data):
                    t = js_text(raw)
                    words = re.sub(r'<[^>]+>', ' ', t)       # a string written by innerHTML: its words, not its tags
                    if (PROSE.search(t) and not CODEY.search(t)) or LONG_DASH.search(words) or DEV_RX.search(words) or PHONE_RX.search(words):
                        self.segs.append((line0 + data.count('\n', 0, at), '[script] ' + re.sub(r'\s+', ' ', words).strip(), 'script'))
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
        # every spelling but the lowercase one, in words AND inside an address a person reads ("VenuePlay.com.au",
        # "support@VenuePlay.com.au"); a link's own address (href) is not read. Lowercase "venue play" is two words.
        for m in re.finditer(r'(?i)(?<![a-z])venue ?play(?![a-z])', t):
            if m.group(0) not in ('venueplay', 'venue play'):
                out.append((l, snip(t, m.start()), None, 'the name is lowercase "venueplay"'))
    return out


# A dash used as punctuation, between words (the gate's own rule): a lone dash in a table cell means "no value yet".
LONG_DASH = re.compile('\\w\\s*[\u2014\u2013]\\s*\\w')


def r2_dash(ctx, segs):
    return [(l, snip(t, m.start()), None, 'a long dash') for l, t in _words(segs) for m in [LONG_DASH.search(t)] if m]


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
                d = '0' + d[2:].lstrip('0')         # +61 4..., +61 (0) 4...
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
        lines = (HELP_LINE, REPLY_LINE) if ctx['kind'] == 'email' else (HELP_LINE,)
        part_of_line = any(L in t or (t.replace('[script] ', '') in L and L in whole) for L in lines)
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
    return (ctx.get('path') or '') == '/index.html'


def is_offer_page(ctx):
    """The offer link's page: the file every offer address is served from (venueplay/_redirects: /offer-*, /nsw/<code>,
    /gflam, /coaster ... all 200 to /nsw)."""
    return (ctx.get('path') or '') in offer_files()


_REWRITES = None


def rewrites():
    """[(source, target)] of the 200 rules (rewrites: the address stays, another file is served) in this tree's
    venueplay/_redirects, in file order. Cloudflare's first match wins."""
    global _REWRITES
    if _REWRITES is None:
        _REWRITES = []
        try:
            for line in open(os.path.join(TREE, 'venueplay', '_redirects'), encoding='utf-8'):
                f = line.split('#', 1)[0].split()
                if len(f) >= 3 and f[2] == '200':
                    _REWRITES.append((f[0], f[1]))
        except OSError:
            pass
    return _REWRITES


def _rule_matches(src, path):
    a, b = [x for x in src.split('/') if x], [x for x in path.split('/') if x]
    for i, x in enumerate(a):
        if x == '*':
            return True
        if i >= len(b) or (not x.startswith(':') and x != b[i]):
            return False
    return len(a) == len(b) or (src.endswith('/') and len(b) == len(a))


def page_file(path, site='venueplay'):
    """The FILE a path is served from: '/' -> '/index.html', '/terms' -> '/terms.html', '/x/' -> '/x/index.html', and on
    venueplay the 200 rewrites of _redirects first ('/offer-jan' and '/gflam/ABC' -> '/nsw.html', '/look/ABC' -> '/look.html')."""
    p = '/' + re.sub(r'/+', '/', urllib.parse.unquote((path or '/').split('?')[0].split('#')[0]).replace('\\', '/')).lstrip('/')
    segs = []
    for s in p.split('/')[1:]:                 # dot segments resolved the way the server would ('/x/../terms' is '/terms')
        if s == '..':
            segs = segs[:-1]
        elif s not in ('.', ''):
            segs.append(s)
    p = '/' + '/'.join(segs) + ('/' if segs and (p.endswith('/') or p.rsplit('/', 1)[-1] in ('.', '..')) else '')
    if site == 'venueplay' and not p.endswith('.html'):
        for src, dst in rewrites():
            if _rule_matches(src, p):
                p = dst
                break
    if p.endswith('/') and p != '/' and os.path.isfile(os.path.join(TREE, site, p.strip('/') + '.html')):
        return p.rstrip('/') + '.html'       # '/help/' is served help.html when there is no help/ folder
    if p.endswith('/'):
        return p + 'index.html'
    return p if p.endswith('.html') else p + '.html'


def offer_files():
    return {'/nsw.html'} | {page_file(dst) for src, dst in rewrites() if re.match(r'^/(?:offer|nsw|gflam|coaster)\b', src)}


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
                      r'|(?i:\b(?:offer|deal|special|pricing) (?:for|in) (?:NSW|QLD|VIC|WA|SA|TAS|NT|New South Wales|Queensland|Victoria|Tasmania)\b)'
                      r'|(?i:\b(?:NSW|QLD|VIC|WA|SA|TAS|NT|New South Wales|Queensland|Victoria|Tasmania|South Australia|Western Australia|Northern Territory)'
                      r'\s+(?:venues?|pubs?|clubs?)\s+(?:get|can get|only get|keep|lock in)\s+(?:the |this |our |a )?(?:offer|deal|special|rate|price)\b)')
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


GAMING = re.compile(r'(?i)\b(?:permit|licen[cs]e|gaming|gambling|paper(?: tickets?)? only|lottery|game of chance|OLGR|restricted|not allowed)\b|\b18\+')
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
        # an error that says what happened ("this link has expired") is the only-show-errors rule working, not a stale promise
        lx = re.sub(r'(?:has|have|had) (?:already )?expired', '', low.replace('expires in 3 days', ''))
        m = re.search(r'\bexpir', lx)
        if m:
            out.append((l, snip(t, max(0, low.find('expir'))), None, '"expires" wording'))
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
    p = page_file(path, site)          # live pretty paths and --dir file paths land on the same key: '/' and 'index.html'
    # an entry is keyed by its venueplay FILE ('/terms.html'); another site's by 'partyplay:/terms.html', so partyplay's
    # /terms never takes venueplay's terms allowances. Exact key only: '/termsx' or '/TERMS' is not '/terms.html'.
    a = (allow.get(p) or allow.get(p.lstrip('/')) if site == 'venueplay' else allow.get(site + ':' + p)) or {}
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


def path_parts(path, query=''):
    """(segments, query keys) the way a server could read them: percent-decoded until it stops changing, slashes
    collapsed, ';params' split off each segment and read as query keys, a decoded '?' read as the query's start, '&' and ';'
    both separators, '.html' dropped from a segment. Lower case."""
    p, q = path or '/', query or ''
    for _ in range(5):
        p2, q2 = urllib.parse.unquote(p), urllib.parse.unquote(q)
        if (p2, q2) == (p, q):
            break
        p, q = p2, q2
    if '?' in p:
        p, extra = p.split('?', 1)
        q = extra + '&' + q
    segs, keys = [], []
    for seg in re.split(r'[/\\]+', p.lower()):
        bits = seg.split(';')
        if bits[0]:
            segs.append(bits[0][:-5] if bits[0].endswith('.html') else bits[0])
        keys += [b.split('=')[0] for b in bits[1:]]
    keys += [kv.split('=')[0] for kv in re.split(r'[&;]', q.lower()) if kv]
    # a form read turns '+' into a space, and many readers take 't[]' or 't[0]' as 't': '?+t=1' and '?t[]=1' are 't'
    return segs, [re.sub(r'(\[[^\]]*\])+$', '', k.replace('+', ' ').strip()).strip() for k in keys]


def check_url(url):
    """The URL, or Refused: an allowed host, https, no port / user, no token route (checked AFTER the path is normalised)."""
    u = urllib.parse.urlsplit(url)
    if u.scheme != 'https':
        raise Refused('%s: https only' % url)
    if '@' in u.netloc or ':' in u.netloc:
        raise Refused('%s: no user, password or port' % url)
    if (u.hostname or '').lower() not in ALLOWED_HOSTS:
        raise Refused('%s: host %s is not one of ours (%s)' % (url, u.hostname, ', '.join(ALLOWED_HOSTS)))
    dec = u.path + '?' + u.query
    for _ in range(5):
        dec = urllib.parse.unquote(dec)
    if re.search(r'[^\x21-\x7e]', dec):
        # a control character, a space or a non-ASCII letter ("%00", "‥" two-dot leader) after decoding: a server or
        # CDN may strip or fold it into a path this check never saw; our pages need none of them
        raise Refused('%s: a control, space or non-ASCII character in the path or query (never sent)' % url)
    segs, keys = path_parts(u.path, u.query)
    if '.' in segs or '..' in segs:
        # a dot segment ("/./s/x", "/x/../s/x", "/%2e%2e/s/x") would be resolved by the server into a path this check never
        # saw; refused outright, so the path a request sends never holds one
        raise Refused('%s: a "." or ".." path segment (resolved by the server: never sent)' % url)
    if (segs and segs[0] in TOKEN_FIRST) or TOKEN_ANY.intersection(segs) or TOKEN_KEYS.intersection(keys):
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
    if errors:
        print('\nNOT READ (%d page(s): never a pass; their rules were not run)' % len(errors))
        for e in errors:
            print('NOT READ %s' % e)
    n = {s: sum(1 for f in findings if f['severity'] == s) for s in SEV_ORDER}
    print('\n%d finding(s): %d MUST, %d SHOULD, %d EYES; %d page(s) not read' % (len(findings), n['MUST'], n['SHOULD'], n['EYES'], len(errors)))
    if json_out:
        json.dump({'offer': offer, 'pages': pages, 'findings': findings, 'not_read': errors}, open(json_out, 'w'), indent=1)
    return (4 if errors else 1) if n['MUST'] else (3 if errors else 0)


# ------------------------------------------------------------------------------------------------ a PROPOSED live list
MAIN_LIST = 'audit-urls-4dec.txt'          # main's own saved list: this tool never writes a file of that name
SITES = (('venueplay', 'https://venueplay.com.au'), ('partyplay', 'https://partyplay.com.au'))


def is_main_list(dest):
    """True when dest names main's list however it is spelled. This Mac's disk ignores case, so 'AUDIT-URLS-4DEC.TXT' IS
    that file; also another Unicode form, a zero-width character, trailing dots or spaces, a '..' or a symlinked folder
    (or a symlink) on the way. The name is compared folded; the real path's name too."""
    def norm(n):
        n = ''.join(c for c in unicodedata.normalize('NFKC', n) if unicodedata.category(c) != 'Cf')
        return n.casefold().rstrip(' .\t')
    return any(norm(os.path.basename(x)) == MAIN_LIST for x in (dest, os.path.normpath(dest), os.path.realpath(dest)))


def pretty_path(rel):
    """The address a page FILE is served at: 'index.html' -> '/', 'help/index.html' -> '/help/', 'terms.html' -> '/terms'."""
    rel = rel.replace(os.sep, '/')
    if rel == 'index.html' or rel.endswith('/index.html'):
        return '/' + rel[:-len('index.html')]
    return '/' + (rel[:-5] if rel.endswith('.html') else rel)


def propose_urls(tree):
    """The lines of a PROPOSED --urls list: every page file of each site at its pretty address, then every fixed source in
    venueplay/_redirects. Each one goes through check_url: a refused one is written as a comment, never as a URL. /app/
    pages (behind sign-in) and routes that need a code (':code', '*') are comments for main to decide on. Reads files only."""
    out = ['# PROPOSED A2 live list, written by tools/audit-a2-live-lint.py --propose-urls (no network). For MAIN to review:',
           '# save the lines you keep as builds/%s; this tool never writes that file. One URL a line; # comments.' % MAIN_LIST,
           '# Not in the tree (add by hand if wanted): the api answers a page reads (review-audit-tools-4dec.md list).']
    seen = set()

    def add(url, note=''):
        if url in seen:
            return
        seen.add(url)
        try:
            check_url(url)
            out.append(url + (('    # ' + note) if note else ''))
        except Refused as x:
            out.append('# refused, never fetched: %s' % x)
    with NoNetwork():
        for site, base in SITES:
            root = os.path.join(tree, site)
            if not os.path.isdir(root):
                continue
            out.append('')
            out.append('# %s: every page file, at its address' % site)
            later = []
            for r, dirs, files in os.walk(root):
                dirs[:] = sorted(x for x in dirs if not x.startswith('.') and x not in ('vendor', 'node_modules'))
                for f in sorted(files):
                    if f.endswith('.html'):
                        rel = os.path.relpath(os.path.join(r, f), root).replace(os.sep, '/')
                        if rel.startswith('app/'):
                            later.append(rel)
                        else:
                            add(base + pretty_path(rel))
            if later:
                out.append('# %s: behind sign-in (/app/): a GET has no cookies, so only the page shell; main decides' % site)
                out += ['#   %s%s' % (base, pretty_path(rel)) for rel in sorted(later)]
            if site == 'venueplay':
                out.append('')
                out.append('# venueplay/_redirects: every fixed source (200 = served from another file, 30x = followed)')
                try:
                    lines = open(os.path.join(root, '_redirects'), encoding='utf-8').read().splitlines()
                except OSError:
                    lines = []
                for line in lines:
                    f = line.split('#', 1)[0].split()
                    if len(f) < 3:
                        continue
                    if ':' in f[0] or '*' in f[0]:
                        out.append('# needs a real code, not proposed: %s -> %s %s' % (f[0], f[1], f[2]))
                    else:
                        add(base + f[0], '%s %s' % (f[2], f[1]))
    return out


def parse_args(argv):
    a = list(argv[1:])
    o = {'dir': None, 'urls': None, 'json': None, 'offer': None, 'date': None, 'allow': None, 'site': None, 'list': [],
         'propose-urls': None}
    if a[:1] == ['--propose-urls']:
        if len(a) != 2 or a[1].startswith('-'):
            return None
        o['propose-urls'] = a[1]
        return o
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
    if o['propose-urls']:
        dest = os.path.abspath(os.path.expanduser(o['propose-urls']))
        if is_main_list(dest) or os.path.lexists(dest):
            print('REFUSED, nothing written: %s %s (this tool never writes over a file, nor main\'s %s)' % (
                dest, 'is main\'s list' if is_main_list(dest) else 'already exists', MAIN_LIST))
            return 2
        if not os.path.isdir(os.path.dirname(dest)):
            print('REFUSED, nothing written: no folder %s' % os.path.dirname(dest))
            return 2
        lines = propose_urls(TREE)
        with open(dest, 'x', encoding='utf-8') as fh:          # 'x': fails rather than replace a file made meanwhile
            fh.write('\n'.join(lines) + '\n')
        n = sum(1 for l in lines if l.startswith('https://'))
        print('PROPOSED list written: %s (%d URL(s), %d comment line(s)); main reviews it and saves its own %s' % (
            dest, n, sum(1 for l in lines if l.startswith('#')), MAIN_LIST))
        return 0
    try:
        when =datetime.datetime.now(BNE) if not o['date'] else datetime.datetime.strptime(o['date'], '%Y-%m-%d').replace(hour=10, tzinfo=BNE)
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
        # one URL a line; a line starting '#' and a ' #' note after a URL are comments (a URL's own '#' has no space before it)
        urls += [l.split(' #', 1)[0].strip() for l in open(o['urls']) if l.strip() and not l.strip().startswith('#')]
    try:
        findings, pages, errors = run_urls(urls, allow, offer, when.date(), limiter, getter, o['site'])
    except Refused as x:
        print('REFUSED, nothing was fetched: %s' % x)
        return 2
    return report(findings, pages, errors, offer, o['json'], 'live, GET only')


if __name__ == '__main__':
    sys.exit(main(sys.argv))
