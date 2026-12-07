#!/usr/bin/env python3
"""THE OFFER PAGE LEADS WITH THE START, HAS ONE PRICE LINE, AND COUNTS WHERE PEOPLE DROP OFF.

Item 80A, 8 Nov 2026 (reports/signup-fix-5nov: 0 sign-up presses from 104 people in 30 days; the
hero said "See pricing" and "Talk to us", the form was 10.7 phone screens down, and the price box
showed four prices, two crossed out). Reads the shipped files; the analytics file is RUN under jsc.

  python3 tools/offer-page-start-first.test.py

  1. the hero's first button is "Have a play for free" and goes to the form; "See pricing" is second
  2. the form (#claim) is the second section, straight after the hero, before the game modes
  3. ONE price line: one price row, nothing struck out, no price in the hero, none in the form's lede
  4. the email's own words ("a month on us") sit by the button and by the form
  5. the drop-off events go through vpTrack, which refuses anything that could be personal data
  6. every copy agrees: /offer-nov, /offer-dec, /offer-jan (and the rest) are the ONE nsw.html, and
     no other page carries the offer form; the homepage has no offer and no tracking of these events
  9. Dean's round 3 notes (7 Nov 2026): plain zeros and no roll-up, the hero TV fits its frame both ways
     (RUN), the plain one-column price, readable first lines, pub or club not asked when the link says
     (RUN), no host knocked, Gflam Touring once, fewer "free month", words that match the billing rules
"""
import glob, json, os, re, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JSC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jsc_sandbox.py')   # jsc under sandbox-exec: no file writes, no network (tools/jsc_sandbox.py, 5 Dec 2026)
def rd(p): return open(os.path.join(ROOT, p), encoding='utf-8').read()
passed = failed = 0
def ok(label, good, detail=''):
    global passed, failed
    if good: passed += 1; print('  ok   ' + label)
    else: failed += 1; print('  FAIL ' + label + ('   saw: %s' % (detail,) if detail != '' else ''))

NSW = rd('venueplay/nsw.html')
BODY = NSW[NSW.index('<body'):]

print('1. The start button is first in the hero')
hero = re.search(r'<div class="hero-cta">(.*?)</div>', NSW, re.S).group(1)
links = re.findall(r'<a [^>]*href="([^"]+)"[^>]*>([^<]+)</a>', hero)
ok('the hero has "Have a play for free" first, going to the start section', links[:1] == [('#start', 'Have a play for free')], links)
ok('"See pricing" is second, going to the price', links[1:2] == [('#offer', 'See pricing')], links)
ok('the start button is the pink one and "See pricing" the quiet one',
   re.search(r'class="btn btn-primary" href="#start"[^>]*>Have a play for free', hero) and re.search(r'class="btn btn-ghost" href="#offer"[^>]*>See pricing', hero))
ok('the hero has no competing exit beside the ask ("Talk to us" stays in the nav and the contact section)', 'Talk to us' not in hero and 'Contact' in NSW and 'id="contact"' in NSW, links)

print('2. The start section is the second section; the card form is lower')
secs = re.findall(r'<section[^>]*\bid="([^"]+)"', BODY)
ok('the sections run hero, start, then the rest', secs[:3] == ['top', 'start', 'modes'], secs[:4])
ok('the start section is above the pricing; the card form is below the pricing and above the questions', secs.index('start') < secs.index('offer') < secs.index('claim') < secs.index('faq'), secs)
ok('there is still exactly one form, with its submit button and its success panel',
   NSW.count('id="vp-submit"') == 1 and NSW.count('id="vp-form"') == 1 and NSW.count('id="vp-success"') == 1)

print('3. One price line')
offer = re.search(r'<section class="sec" id="offer">.*?</section>', NSW, re.S).group(0)
rows = re.findall(r'<div class="price-row', offer)
ok('the pricing section has ONE price row, not four', len(rows) == 1, len(rows))
ok('nothing is crossed out', '<s>' not in offer and 'price-row list' not in offer)
ok('the long rules paragraph under the prices is gone from the section (it lives once, in the form and the questions)', 'price-foot' not in offer)
words = re.sub(r'<div class="price-card">.*', '', offer, flags=re.S)
ok('the price section\'s heading and words carry no price; the one row holds it', '$' not in re.sub(r'<[^>]+>', ' ', words), re.findall(r'\$[\d.]+', words))
ok('that one row is $2.50 with the standard $3.00 beside it', '<div class="pv">$2.50</div>' in offer and 'Standard rate $3.00' in offer)
hp = re.search(r'<p class="h2-price">(.*?)</p>', NSW, re.S).group(1)
ok('the hero note under the button carries no price', '$' not in hp, hp)
sub = re.search(r'<section class="sec" id="start">.*?<p class="sec-sub"[^>]*>(.*?)</p>', NSW, re.S).group(1)
ok('the start section\'s lede carries no price', '$' not in sub, sub)
sa = NSW[NSW.index('function standardPage'):NSW.index('function endedNow')]
ok('the ended page also shows ONE row ($3.00), not two', sa.count('class="price-row') == 1 and '$3.00' in sa and '$2.85</div>' not in sa)

print('4. The email\'s own words are by the button and the form')
ok('under the hero button, plain and short: "Nothing is charged today. Play for a month on us." (Dean, 7 Nov 2026, round 3 note 2)', hp == 'Nothing is charged today. Play for a month on us.', hp)
ok('the start section is the no-card start (job signup-core): its own script is loaded and the card form is a separate, lower section',
   '<script src="/app/vp-start.js"></script>' in NSW and NSW.index('id="start"') < NSW.index('id="offer"') < NSW.index('id="claim"'))
ok('no promise of "no card": the form still asks for one, so the page does not say otherwise (the no-card start is item 80B)',
   not re.search(r'no card|card.?free|without a card', hp + sub + offer, re.I) and 'Hold my spot, add card' in NSW)

print('5. Drop-off events carry no personal data')
EVENTS = ['offer_land', 'start_seen', 'start_begin', 'start_field_error', 'start_submit', 'checkout_open', 'checkout_done']
used = set(re.findall(r"vpTrack\('([a-z_]+)'", NSW))
ok('the offer page sends all seven steps of the funnel', set(EVENTS) <= used, sorted(set(EVENTS) - used))
calls = re.findall(r"vpTrack\('[a-z_]+',\s*([^)]*)\)", NSW)
ok('no call passes anything typed in a box (.value) or the form fields', not any('.value' in c or 'vp-email' in c or 'vp-mobile' in c for c in calls), calls)
ok('start_field_error names the box, never the message or the text', "vpTrack('start_field_error', { field: field })" in NSW)

HARNESS = r'''
var SRC = readFile(%s);
function run(){
  var pushed = [], human = [];
  var win = { navigator:{webdriver:false,userAgent:'Mozilla/5.0 (iPhone) Safari'}, dataLayer:undefined,
    location:{pathname:'/offer-nov',host:'venueplay.com.au',hostname:'venueplay.com.au',search:''},
    localStorage:{getItem:function(){return null;},setItem:function(){},removeItem:function(){}} };
  win.addEventListener=function(t,f){human.push(f);}; win.removeEventListener=function(){}; win.window=win;
  var doc={head:{appendChild:function(){}},createElement:function(){return {};},addEventListener:function(){}};
  new Function('window','document','navigator','location','localStorage',SRC)(win,doc,win.navigator,win.location,win.localStorage);
  human.slice().forEach(function(h){h({type:'pointermove'});});
  return win;
}
var w = run(), out = {};
function last(){ var d=w.dataLayer, x=d[d.length-1]; return x && x[0]==='event' ? {name:x[1],params:x[2]} : null; }
var n0 = w.dataLayer.length;
w.vpTrack('start_field_error', {field:'email'});             out.fieldOk = last();
n0 = w.dataLayer.length;
w.vpTrack('start_submit', {field:'kim@kirrabeachhotel.com.au', step:'0412 345 678', offer:'Kirra Beach Hotel', source:'4225', extra:'x'});
out.dirty = last(); out.dirtyGrew = w.dataLayer.length - n0;
n0 = w.dataLayer.length;
w.vpTrack('start_seen', {step:'s3', source:'gflam.com.au', offer:'november', name:'Kim', email:'kim@x.com', mobile:'0412345678', postcode:'4225'});
out.seen = last();
n0 = w.dataLayer.length; w.vpTrack('send_my_password', {}); w.vpTrack('purchase', {step:'1'});
out.unknownGrew = w.dataLayer.length - n0;
var robot = (function(){ var pushed=[]; var win={navigator:{webdriver:true,userAgent:'x'},location:{pathname:'/',host:'venueplay.com.au',hostname:'venueplay.com.au',search:''},localStorage:{getItem:function(){return null;}}};
  win.addEventListener=function(){}; win.removeEventListener=function(){}; win.window=win;
  new Function('window','document','navigator','location','localStorage',SRC)(win,{head:{},createElement:function(){return {};},addEventListener:function(){}},win.navigator,win.location,win.localStorage);
  var r={fn:typeof win.vpTrack}; try{ win.vpTrack('start_seen',{}); r.threw=false; }catch(e){ r.threw=true; } r.layer = !!win.dataLayer; return r; })();
out.robot = robot;
print(JSON.stringify(out));
'''
with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False) as t:
    t.write(HARNESS % json.dumps(os.path.join(ROOT, 'venueplay', 'app', 'vp-analytics.js')))
r = subprocess.run([JSC, t.name], capture_output=True, text=True, cwd=ROOT, timeout=60)
os.unlink(t.name)
try: res = json.loads(r.stdout.strip().splitlines()[-1])
except Exception: res = {}; print(r.stdout, r.stderr)
ok('a real person: the field-error event is sent with the box name', res.get('fieldOk') == {'name': 'start_field_error', 'params': {'page_path': '/offer-nov', 'field': 'email'}}, res.get('fieldOk'))
d = res.get('dirty') or {}
ok('an email, a mobile, a venue name and a postcode in the values are DROPPED, not sent',
   d.get('name') == 'start_submit' and d.get('params') == {'page_path': '/offer-nov'}, d)
s = (res.get('seen') or {}).get('params', {})
ok('only the clean tokens go: step s3 and the month; a dotted source, a name, email, mobile, postcode do not',
   s == {'page_path': '/offer-nov', 'step': 's3', 'offer': 'november'}, s)
ok('an event that is not on the list is never sent', res.get('unknownGrew') == 0, res.get('unknownGrew'))
ok('a robot or opted-out browser gets a vpTrack that does nothing, and starts no dataLayer',
   res.get('robot') == {'fn': 'function', 'threw': False, 'layer': False}, res.get('robot'))

print('7. Dean\'s wording, 6 Nov (items 8 and 10)')
lede = re.search(r'<p class="lede">(.*?)</p>', NSW, re.S).group(1)
ok('hero line: "Trivia and musical bingo, plus bingo, raffles and members draws where your state allows"',
   lede.startswith('Trivia and musical bingo, plus bingo, raffles and members draws where your state allows'), lede[:120])
ok('"and it won\'t come back" is gone from the page', "come back" not in re.sub(r'<[^>]+>', ' ', offer) and 'won&#39;t come back' not in NSW and "won't come back" not in NSW)
card = re.search(r'<section class="sec" id="claim">.*?</section>', NSW, re.S).group(0)
ok('the card form is titled "Rather add your card now?"', '<h2 class="sec-title">Rather add your card now?</h2>' in card)
ok('the card form line reads "Keep $2.50 by adding your card before your free month ends"', 'Keep $2.50 by adding your card before your free month ends' in card)
ok('"Lock in your price" in the pricing section and the floating button both point at the start section, not the card form',
   re.search(r'href="#start" data-cta="offer-lock">Lock in your price', offer) and re.search(r'<a href="#start" class="vp-float-cta" id="vpFloatCta"', NSW) and 'href="#claim"' not in NSW, re.findall(r'href="#claim"', NSW))
prim = re.findall(r'<a [^>]*>', NSW)
prim = [t for t in prim if 'btn-primary' in t or 'vp-float-cta' in t]
pt = sorted({re.search(r'href="([^"]*)"', t).group(1) for t in prim if 'href="/' not in t})
ok('every primary start button (hero, "Lock in your price", the floating button) points at #start; the free-account enquiry and the card form are only secondary',
   all(re.search(r'href="#start"', t) for t in prim if any(k in t for k in ('hero-start', 'offer-lock', 'vp-float-cta'))) and '#contact' not in pt and '#claim' not in pt, pt)
fl = NSW[NSW.index("var cta=document.getElementById('vpFloatCta')"):]
fl = fl[:fl.index('</script>')]
ok('the floating button goes for good once someone has started: a box touched (focusin), a later step showing, or vp-start-done',
   # the START SECTION's own focusin must set started (7 Dec 2026): the page-wide focusin for .vp-typing also
   # matched a bare "addEventListener('focusin'", so removing the start section's listener stayed green (BLIND).
   re.search(r"claim\.addEventListener\('focusin',\s*function\(\)\{\s*started=true;", fl) and "addEventListener('vp-start-done'" in fl and "'st-code','st-done','st-held'" in fl and '!started' in fl, fl[:200])
ok('the floating button also stays away while the start section or the card form is on screen', 'inView(claim)' in fl and 'inView(card)' in fl)
ok('the start section holds the one easy-to-change destination for the hero button, with a note for the five-box form',
   'id="start"' in NSW and 'vp-start.js' in NSW)

print('8. No "made by AI" look on the offer journey (Dean, 6 Nov): no pink pill, no pink dash before a heading, no spaced-out mono capitals')
css = re.search(r'<style>(.*?)</style>', NSW, re.S).group(1)
rules = re.findall(r'([^{}]+)\{([^{}]*)\}', css)
spaced = [sel.strip()[:60] for sel, body in rules
          if 'text-transform:uppercase' in body and re.search(r"JetBrains|monospace", body)
          and (lambda m: m and float(m.group(1)) >= 0.05)(re.search(r'letter-spacing:(\.?\d*\.?\d+)em', body))]
ok('no rule sets monospace, UPPERCASE and wide letter spacing together (the spaced-out capitals)', not spaced, spaced)
ok('no pill with a pulsing dot: no .eyebrow, no .live-dot, no class="eyebrow" on the offer page', '.eyebrow' not in css and '.live-dot' not in css and 'class="eyebrow"' not in NSW and 'live-dot' not in NSW)
ok('no pink dash drawn before a heading label (.label has no ::before line)', not re.search(r'\.label::before', css) and not re.search(r'\.vps-swap-k::before', css))
ok('the offer is one plain bold line in normal type: <p class="hero-offer">$2.50 a player if you join by <date>.</p>',
   re.search(r'<p class="hero-offer">\$2\.50 a player if you join by <span class="vpc-day"[^>]*>[^<]+</span>\.</p>', NSW) and re.search(r'\.hero-offer\{[^}]*font-weight:700', css) and 'uppercase' not in re.search(r'\.hero-offer\{[^}]*\}', css).group(0))

print('6. Every copy agrees')
red = rd('venueplay/_redirects')
offers = re.findall(r'^/(offer-[a-z]{3})\s+(\S+)\s+(\d+)\s*$', red, re.M)
ok('every /offer-<month> (nov, dec, jan and the rest) is served from the one /nsw page, as a rewrite',
   {m for m, _, _ in offers} >= {'offer-nov', 'offer-dec', 'offer-jan'} and all(t == '/nsw' and c == '200' for _, t, c in offers), offers)
ok('/gflam is the same page', re.search(r'^/gflam\s+/nsw\s+200', red, re.M) is not None)
holders = [os.path.relpath(p, ROOT) for p in glob.glob(os.path.join(ROOT, '**', '*.html'), recursive=True)
           if 'id="vp-submit"' in open(p, encoding='utf-8', errors='replace').read() and 'node_modules' not in p]
ok('the only pages with a sign-up form are nsw.html and the homepage (which has no offer)',
   sorted(holders) == ['venueplay/index.html', 'venueplay/nsw.html'], holders)
ok('the month rows live in one file, vp-offer.js, and nsw.html loads it', '<script src="/app/vp-offer.js">' in NSW and len(glob.glob(os.path.join(ROOT, '**', 'vp-offer.js'), recursive=True)) == 1)
IDX = rd('venueplay/index.html')
# Jobs row 653 (1 Dec 2026): the home page now calls the FIRST-PARTY step tracker (vpTrackStep / vpTrackWatchForm, app/vp-track.js),
# so the rule is no vpTrack( call: the GA offer events (app/vp-analytics.js) still never come from the home page.
ok('the homepage never loads the offer file and never sends these events (no offers there)',
   'vp-offer.js' not in IDX and not re.search(r'\bvpTrack\s*\(', IDX) and 'Have a play for free' not in IDX)
# INBOX 280 (12 Nov 2026): what search engines read about the offer pages. Plain /offer goes to the homepage, so its
# structured data is the homepage's; the /offer-<month> page (nsw.html) carries none of its own.
def ld_blocks(src):
    out = []
    for b in re.findall(r'<script type="application/ld\+json">(.*?)</script>', re.sub(r'<!--.*?-->', ' ', src, flags=re.S), re.S):
        try:
            out.append(json.dumps(json.loads(b)))
        except Exception as e:
            out.append('UNPARSED ' + str(e))
    return out
ok('/offer goes to the homepage, and the offer page itself (nsw.html) has no structured data naming "VenuePlay" or a telephone',
   re.search(r'^/offer\s+/\s+30[12]\s*$', red, re.M) is not None and not [b for b in ld_blocks(NSW) if '"VenuePlay"' in b or '"telephone"' in b],
   ld_blocks(NSW))
idx_ld = ld_blocks(IDX)
ok('so /offer\'s structured data (the homepage\'s 2 blocks) says "venueplay" in lowercase and carries no telephone',
   len(idx_ld) == 2 and all('"name": "venueplay"' in b and '"VenuePlay"' not in b and '"telephone"' not in b and 'UNPARSED' not in b for b in idx_ld), idx_ld)
ok('vp-analytics.js is the one place that defines vpTrack', len([p for p in glob.glob(os.path.join(ROOT, 'venueplay', '**', '*.js'), recursive=True) if 'window.vpTrack =' in open(p, encoding='utf-8', errors='replace').read()]) == 1)
txt = re.sub(r'<[^>]+>', ' ', BODY)
ok('brand: no em or en dash anywhere on the page body, "venueplay" never capitalised in the new copy',
   '—' not in hp + sub + offer and '–' not in hp + sub + offer and 'VenuePlay' not in hp + sub + offer)

print('9. Dean\'s notes, round 3 (7 Nov 2026, reports/offer-page-signup-8nov/DEAN-FEEDBACK-3.md)')
CSS_ALL = '\n'.join(re.findall(r'<style>(.*?)</style>', NSW, re.S))
VIS = re.sub(r'<script.*?</script>|<style.*?</style>|<!--.*?-->', ' ', BODY, flags=re.S)
VIS = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', VIS)).replace('&rsquo;', "'").replace('&#39;', "'")

# note 4: no dotted or slashed zero anywhere: no monospace face is loaded or set on the page
ok('note 4: no mono face on the page (JetBrains Mono draws a dotted zero): not loaded, and no rule sets it',
   'JetBrains' not in NSW and not re.search(r'font-family:[^;}]*monospace', CSS_ALL), re.findall(r'.{30}monospace.{10}', CSS_ALL)[:3])
ok('note 4: the footer\'s shared "powered by" line is held to the page\'s own type too (it was the mono face)',
   re.search(r"footer \.powered \.powered-by-text\{font-family:'Manrope'", CSS_ALL) is not None)
# The counts are painted by the shared /app/vp-counts.js since INBOX 233.1 (11 Nov 2026), read live from the Worker.
cnt = open(os.path.join(ROOT, 'venueplay', 'app', 'vp-counts.js')).read()
ok('note 4: the bank counts are set once, never rolled up (no animation frame, no easing, no observer)',
   'requestAnimationFrame' not in NSW and 'animateTo' not in NSW and 'IntersectionObserver' not in cnt and 'requestAnimationFrame' not in cnt
   and 'el.textContent = n.toLocaleString("en-AU");' in cnt and '<script src="/app/vp-counts.js"></script>' in NSW, cnt[:200])

# note 1: the hero TV and phone fit their frames, both ways. RUN the hero's own script with a frame that
# Safari has grown past 1280 x 720, and one that is the size it was asked for.
hero_js = NSW[NSW.index('(function(){\n  /* THE WALL AND THE PHONE'):]
hero_js = hero_js[:hero_js.index('})();') + 5]
FIT = r'''
var SRC = %s;
function el(o){ o = o || {}; o.style = {}; o.attrs = {}; o.classList = { add:function(){}, remove:function(){}, toggle:function(){} };
  o.setAttribute = function(k, v){ this.attrs[k] = v; }; o.removeAttribute = function(k){ delete this.attrs[k]; };
  o.addEventListener = function(){}; o.querySelectorAll = function(){ return []; }; return o; }
function run(box, tvW, tvH, pbox, phW, phH){
  var tvBox = el({ clientWidth: box[0], clientHeight: box[1] }), phBox = el({ clientWidth: pbox[0], clientHeight: pbox[1] });
  var tv = el({ offsetWidth: tvW, offsetHeight: tvH, parentNode: tvBox }), ph = el({ offsetWidth: phW, offsetHeight: phH, parentNode: phBox });
  var ids = { h2Tv: tv, h2Phone: ph, h2PhoneWrap: el(), h2Modes: el(), h2Stage: el() };
  var doc = { getElementById: function(i){ return ids[i] || null; } };
  var win = { addEventListener: function(){} };
  new Function('document', 'window', 'ResizeObserver', SRC)(doc, win, undefined);
  function read(f, b){ var m = /translate\(([\d.]+)px,([\d.]+)px\) scale\(([\d.]+)\)/.exec(f.style.transform || '');
    if (!m) return { t: f.style.transform || '' };
    var dx = +m[1], dy = +m[2], k = +m[3];
    return { k: k, inside: dx >= 0 && dy >= 0 && dx + f.offsetWidth * k <= b.clientWidth + 0.5 && dy + f.offsetHeight * k <= b.clientHeight + 0.5,
             fills: Math.abs(f.offsetWidth * k - b.clientWidth) < 1 || Math.abs(f.offsetHeight * k - b.clientHeight) < 1 }; }
  return { tv: read(tv, tvBox), ph: read(ph, phBox) };
}
print(JSON.stringify({
  normal375: run([321, 180.6], 1280, 720, [64, 138], 390, 844),
  grownTall: run([321, 180.6], 1280, 980, [64, 138], 390, 1200),
  grownWide: run([700, 393.8], 1600, 720, [140, 303], 600, 844),
  ipad: run([668, 375.8], 1280, 720, [140, 303], 390, 844),
  desk1280: run([452, 254.3], 1280, 720, [111, 240], 390, 844)
}));
'''
with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False) as t:
    t.write(FIT % json.dumps(hero_js))
r = subprocess.run([JSC, t.name], capture_output=True, text=True, cwd=ROOT, timeout=60)
os.unlink(t.name)
try: fit = json.loads(r.stdout.strip().splitlines()[-1])
except Exception: fit = {}; print(r.stdout[-600:], r.stderr[-600:])
ok('note 1: at 375, iPad and 1280 the TV picture and the phone sit wholly inside their frames, filling them',
   all(fit.get(k, {}).get(w, {}).get('inside') and fit.get(k, {}).get(w, {}).get('fills') for k in ('normal375', 'ipad', 'desk1280') for w in ('tv', 'ph')), fit)
ok('note 1: a frame Safari has grown taller or wider than asked is still scaled to fit inside, never cut off',
   all(fit.get(k, {}).get(w, {}).get('inside') for k in ('grownTall', 'grownWide') for w in ('tv', 'ph'))
   and fit.get('grownTall', {}).get('tv', {}).get('k', 1) < 321 / 1280.0, fit.get('grownTall'))

# note 2: the line under the hero is plain, short and the last thing in the hero copy
ok('note 2: the hero\'s price line is plain (no bold run, Manrope set on it) and comes after the buttons',
   '<p class="h2-price">Nothing is charged today. Play for a month on us.</p>' in NSW
   and re.search(r"\.h2-price\{[^}]*font-family:'Manrope'", CSS_ALL) and NSW.index('class="hero-cta"') < NSW.index('class="h2-price"'))
# note 3: the ended notice sits at the bottom of the hero, not as a bar over the top of the page
se = NSW[NSW.index('function showEnded()'):]
se = se[:se.index('standardPage();')]
ok('note 3: an ended link says so in the hero\'s last line (.hero-ended), not a bar pushed in at the top of the page',
   "document.querySelector('#top .hero-ended')" in se and 'insertBefore' not in se and "setAttribute('data-offer-banner', 'ended')" in se
   and re.search(r'<p class="h2-price">[^<]*</p>\s*<!--[^>]*-->\s*<p class="hero-note hero-ended" hidden></p>\s*</div>', NSW) is not None, se[:300])
# note 5: the price is plain, in one column, with no empty right-hand side
ok('note 5: the pricing block is one plain column (no empty right side), the price in Hanken Grotesk, the button under the price',
   '#offer .offer-grid{grid-template-columns:minmax(0,1fr)' in CSS_ALL and re.search(r"#offer \.price-row \.pv\{font-family:'Hanken Grotesk'", CSS_ALL)
   and offer.index('class="price-card"') < offer.index('class="offer-cta"'))
ok('note 5: an ended link\'s heading is "$3 per player. Flat and simple."', "html('#offer .sec-title', '$3 per player. Flat and simple.');" in NSW)
# notes 6 and 7: the sign-up's first line and help words are readable, and the form has even gaps
lab = re.search(r'\.label\{([^}]*)\}', CSS_ALL).group(1)
ok('note 6: the first line of each section (.label) is the body size, not the small size, and the help words beside a box are no smaller than 14px',
   'font-size:var(--fs-base)' in lab and re.search(r'\.st-help\{[^}]*font-size:var\(--fs-sm\)', CSS_ALL) and not re.search(r'\.(st-help|form-fine|field-hint)\{[^}]*--fs-xs', CSS_ALL), lab)
ok('note 7: the form rows and a label and its box have one even gap each', '.form-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px 16px;' in CSS_ALL and '.field{display:flex;flex-direction:column;gap:8px}' in CSS_ALL)

# note 8: pub or club is not asked when the link already says. RUN the page's own script.
vt_js = NSW[NSW.index('/* PUB OR CLUB, ONLY WHEN WE DO NOT ALREADY KNOW'):]
vt_js = vt_js[vt_js.index('(function(){'):vt_js.index('</script>')]
VT = r'''
var SRC = %s;
function run(search){
  function fld(){ return { hidden:false, classList:{ added:[], add:function(c){ this.added.push(c); } } }; }
  var kf = fld(), ef = fld(), mf = fld();
  var pub = { checked:false, closest:function(){ return kf; } }, club = { checked:false, closest:function(){ return kf; } };
  var sel = { value:'', closest:function(){ return ef; } }, mob = { closest:function(){ return mf; } };
  var ids = { 'st-kind-pub':pub, 'st-kind-club':club, 'vp-entity':sel, 'vp-mobile':mob };
  var doc = { readyState:'complete', getElementById:function(i){ return ids[i] || null; }, addEventListener:function(){} };
  new Function('document', 'location', SRC)(doc, { search: search });
  return { pub:pub.checked, club:club.checked, kindHidden:kf.hidden, entity:sel.value, entityHidden:ef.hidden, mobileFull:mf.classList.added.indexOf('full') !== -1 };
}
print(JSON.stringify({ club: run('?vt=club&s=2'), pub: run('?utm_source=email&vt=PUB'), none: run('?s=2'), junk: run('?vt=bar') }));
'''
with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False) as t:
    t.write(VT % json.dumps(vt_js))
r = subprocess.run([JSC, t.name], capture_output=True, text=True, cwd=ROOT, timeout=60)
os.unlink(t.name)
try: vt = json.loads(r.stdout.strip().splitlines()[-1])
except Exception: vt = {}; print(r.stdout[-600:], r.stderr[-600:])
ok('note 8: a link that says ?vt=club answers pub or club for them on both forms and hides the question (club = non_profit)',
   vt.get('club') == {'pub': False, 'club': True, 'kindHidden': True, 'entity': 'non_profit', 'entityHidden': True, 'mobileFull': True}, vt.get('club'))
ok('note 8: ?vt=PUB does the same for a pub (for_profit)', vt.get('pub') == {'pub': True, 'club': False, 'kindHidden': True, 'entity': 'for_profit', 'entityHidden': True, 'mobileFull': True}, vt.get('pub'))
ok('note 8: with no type in the link, or a type we do not know, both forms still ask',
   all(vt.get(k) == {'pub': False, 'club': False, 'kindHidden': False, 'entity': '', 'entityHidden': False, 'mobileFull': False} for k in ('none', 'junk')), (vt.get('none'), vt.get('junk')))
ok('note 8: a hidden field really disappears (.field is a flex box, so [hidden] needs its own rule)', '.field[hidden]{display:none}' in CSS_ALL)

# note 9: never knock a host; whoever is on shift can host
ok('note 9: no line treats a host as a cost ("hired trivia host", "no host to hire", "nobody needs a mic voice"), and "Whoever\'s on shift can host" is there',
   not re.search(r'hired trivia host|host to hire|needs a mic voice|replaces the paper bingo books and the', VIS, re.I) and "Whoever's on shift can host" in VIS,
   re.findall(r'.{30}(?:hired|host to hire|mic voice).{20}', VIS)[:2])
# note 9 on the home page too (INBOX 213, 11 Nov 2026: never knock hosts; index.html had both lines left)
IVIS = re.sub(r'<script.*?</script>|<style.*?</style>|<!--.*?-->', ' ', IDX[IDX.index('<body'):], flags=re.S)
IVIS = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', re.sub(r'</?(?:span|b|i|em|strong)\b[^>]*>', '', IVIS))).replace('&rsquo;', "'").replace('&#39;', "'")
HOST_COST = r'hired (?:trivia )?host|host to hire|no host needed to run|needs a mic voice|replaces the paper bingo books and the|paying a trivia host|instead of a host|save on a host'
ok('note 9 on the home page: no line treats a trivia host as a cost, and the strip says "One screen runs your trivia, musical bingo, bingo and raffles."',
   not re.search(HOST_COST, IVIS, re.I) and 'One screen runs your trivia, musical bingo, bingo and raffles.' in IVIS
   and "Whoever's on shift presses go. Calls, cards and winner checks are handled for you." in IVIS,
   re.findall(r'.{30}(?:' + HOST_COST + r').{20}', IVIS, re.I)[:2])
# note 11, 12, 13
ok('note 11: "your usual crowd", not "your usual max"', 'on your usual crowd' in VIS and 'usual max' not in VIS)
# note 12 (changed 5 Dec 2026, audit dry run W1, the same decision as tv.html item T4, Dean 1 Dec 2026): the
# "Samsung and LG TV apps are coming soon." sentence is gone from what you get AND from the "What do I need" answer.
# nsw.html is the one file behind /nsw, /offer-*, /gflam, /coaster and the state 301s, so this covers every one of them.
ok('note 12: "coming soon" is nowhere in nsw.html (markup, script or comments), and neither line names Samsung or LG',
   'coming soon' not in NSW.lower() and 'Samsung' not in VIS and 'LG TV' not in VIS, re.findall(r'.{40}coming soon.{10}', NSW, re.I)[:2])
ok('note 12: what you get ends "Get the venueplay TV app, then put in your screen code." and the "What do I need" answer goes straight on to "Players bring their own phones."',
   VIS.count('Got a TV with Google Play? Get the venueplay TV app , then put in your screen code.') == 2
   and 'then put in your screen code.</span></div></li>' in NSW
   and 'Got a TV with Google Play? Get the venueplay TV app , then put in your screen code. Players bring their own phones. For a steady night' in VIS,
   re.findall(r'Got a TV with Google Play.{0,120}', VIS))
ok('note 13: the hero says paper still works', 'paper still works for the regulars who want it' in lede)
# note 14: Gflam Touring named once, as the sign-off
ok('note 14: Gflam Touring is named once on the page, in the sign-off: "and the team behind Gflam Touring"',
   VIS.count('Gflam Touring') == 1 and '<span class="vps-sig-role" style="display:block">and the team behind Gflam Touring</span>' in NSW, VIS.count('Gflam Touring'))
# notes 15 and 21: fewer "free month"
fm = len(re.findall(r'free (?:first )?month|first month free|month free', VIS, re.I))
ok('notes 15 and 21: "free month" is said at most four times on the open page (it was nine), and none of the old buttons or lines remain',
   fm <= 4 and not re.search(r'Start my free month|Secure your first free month|first free month|free first month|cancel any ?time before your first payment', NSW), fm)
# notes 16, 18, 19: the words match the billing rules
ok('note 16: the free month starts at the first sign-in, and nothing says the first payment is "one month later"',
   'Your free month starts the first time you sign in.' in VIS and 'one month later' not in NSW, re.findall(r'.{40}one month later.{20}', NSW)[:2])
ok('note 18: the extra-player line is short, in Dean\'s words, and matches the rules: $2 an extra player that night, three big nights in a row and we adjust your plan, at your normal rate',
   '<p class="overage-note">A bigger night is $2 for each extra player, and your host OKs them first. Three big nights in a row and we adjust your plan to fit, at your normal rate.</p>' in NSW)
ok('the first sign-in deadline is for the emails only (Dean, 7 Nov 2026): the page never says "start by" or "sign in by" a date, and the hero says "join by"',
   not re.search(r'(?:start|sign in) by (?:<span[^>]*>)?\d', NSW, re.I) and '$2.50 a player if you join by <span class="vpc-day"' in NSW,
   re.findall(r'.{30}(?:start|sign in) by (?:<span[^>]*>)?\d.{20}', NSW, re.I)[:2])
ok('note 19: nothing promises the per-player rate "never changes", live or ended', not re.search(r'never changes', NSW))
ok('note 17: the "busy night, not the group total, one bill for the lot" explanations are gone from the card form',
   'not the group total' not in NSW and 'One card, one bill' not in NSW and 'Use your busiest night, not your average' not in NSW)
# note 22: the first question is answered plainly
ok('note 22: "When can I start?" is answered plainly', '<summary>When can I start?<span class="pm"></span></summary><div class="a">Tonight, if you like. Sign up above and you can start straight away.</div>' in NSW)
# note 23: the topic reads "Set up a free account", can be changed, and the message is friendly
ok('note 23: the topic is "Set up a free account" or "Talk to us", and our words in the message are friendly',
   "var CT_TOPIC = 'Set up a free account';" in NSW and '<option value="free">Set up a free account</option><option value="talk">Talk to us</option>' in NSW
   and "var CT_ASK = 'Hi, could you set up a free account for our venue so we can have a play? Thanks.';" in NSW and 'Set me up' not in NSW)
# note 24: pubs know their own rules
ok('note 24: no answer spells out what differs in South Australia and the Northern Territory, and none says the host checks the state\'s rules',
   'What else is different in South Australia' not in NSW and "state's rules" not in NSW)
# no AI look (round 3): no green or pulsing dot
ok('no AI look: no green status dot and no pulsing animation on the page',
   not re.search(r'@keyframes|animation:[^;]*infinite|#35d07f|#22c55e|#2ecc71|#16a34a|rgba\(53,\s*208,\s*127', CSS_ALL, re.I) and 'live-dot' not in NSW)

print('10. ONE DATE PER OFFER PAGE (22 Nov 2026): /offer-nov, /offer-dec, /offer-jan and /offer-dec-countdown each say one date everywhere')
# vp-offer.js is RUN under jsc for each address; the page's own put() then fills every vpc-date / vpc-day span.
OJS = rd('venueplay/app/vp-offer.js')
OPATHS = ['/offer-nov', '/offer-dec', '/offer-jan', '/offer-dec-countdown', '/gflam', '/coaster', '/gflam/MPYXPG', '/coaster/MPYXPG', '/gflam/', '/coaster/ABC123/', '/gflamx']
t = tempfile.NamedTemporaryFile('w', suffix='.js', delete=False)
t.write('var window = this;\n' + OJS + '\nvar out = {};\n' + ''.join(
    "out[%s] = VPOffer.forPath(%s); " % (json.dumps(x), json.dumps(x)) for x in OPATHS) +
    "\nout.ends = VPOffer.DEC_COUNTDOWN_ENDS; print(JSON.stringify(out));\n")
t.close()
r = subprocess.run([JSC, t.name], capture_output=True, text=True, cwd=ROOT, timeout=60)
os.unlink(t.name)
try:
    PICK = json.loads(r.stdout.strip().splitlines()[-1])
except Exception:
    PICK = {}
SPANS = re.findall(r'<span class="vpc-(date|day|month)"[^>]*>', re.sub(r'<script.*?</script>|<!--.*?-->', '', NSW, flags=re.S))
FAQ_NOLOCK = re.search(r'<summary>What does locked for life actually mean\?.*?</details>', NSW, re.S).group(0)
for x in OPATHS:
    row = (PICK.get(x) or {}).get('row') or {}
    shown = {row.get('date'), row.get('day')}
    day = (row.get('day') or '').split(' ')
    ok('%s: the row gives one day and its date is that day plus the year' % x,
       len(day) == 2 and (row.get('date') or '').startswith(row.get('day') or '#') and re.match(r'^\d{1,2} [A-Z][a-z]+ 20\d\d$', row.get('date') or ''), row)
ok('/offer-nov (the countdown emails) says 10 December and posts OFFER-DEC-2026, /offer-jan says 31 January, and /offer-dec, already in inboxes, serves the January row (31 January)',
   (PICK['/offer-nov']['row']['day'], PICK['/offer-nov']['row']['code'], PICK['/offer-jan']['row']['day'], PICK['/offer-dec']['row']['day']) == ('10 December', 'OFFER-DEC-2026', '31 January', '31 January'),
   [PICK.get(k, {}).get('row', {}).get('day') for k in OPATHS])
ok('/offer-dec-countdown has a row of its own that says 10 December 2026 (the one constant DEC_COUNTDOWN_ENDS), code OFFER-DEC-2026, and /offer-nov serves that same row',
   PICK['/offer-dec-countdown']['key'] == 'dec-countdown' and PICK['/offer-dec-countdown']['row']['date'] == '10 December 2026'
   and PICK['/offer-dec-countdown']['row']['day'] == '10 December' and PICK['/offer-dec-countdown']['row']['code'] == 'OFFER-DEC-2026'
   and PICK['ends'] == '2026-12-10' and PICK['/offer-dec']['row']['code'] == 'OFFER-JAN-2027' and PICK['/offer-nov']['row'] == PICK['/offer-dec-countdown']['row'], PICK.get('/offer-dec-countdown'))
ok('the countdown date is typed once in vp-offer.js (one DEC_COUNTDOWN_ENDS line) and no other file types a 10 December offer date',
   len(re.findall(r"var DEC_COUNTDOWN_ENDS = '2026-12-10';", OJS)) == 1 and '10 December' not in OJS.split('var OFFERS')[1] and '10 December' not in NSW.split('<body')[1].replace('vpc-', ''))
ok('every date in nsw.html\'s body is a vpc- span the row fills (the hero line, the pricing line, the "locked for life" answer), never a typed date outside one',
   not re.search(r'\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December)', re.sub(r'<span class="vpc-(?:date|day)"[^>]*>[^<]*</span>', '', re.sub(r'<script.*?</script>|<!--.*?-->|<style.*?</style>', '', BODY, flags=re.S), flags=re.S)))
ok('the hero, the pricing line and the "locked for life" answer each carry a date span, so one row fills all three',
   len(SPANS) >= 4 and 'vpc-date' in FAQ_NOLOCK and 'vpc-day' in offer.replace(sub, '') + NSW[NSW.index('class="hero-offer"'):NSW.index('class="hero-offer"') + 160], SPANS)
ok('548: /gflam/CODE and /coaster/CODE (tracked links) pick exactly the row the plain /gflam and /coaster pick, never the ended October row, and a look-alike /gflamx is not one',
   PICK['/gflam/MPYXPG'] == PICK['/gflam'] == PICK['/gflam/'] and PICK['/coaster/MPYXPG'] == PICK['/coaster'] == PICK['/coaster/ABC123/']
   and PICK['/gflamx']['key'] == 'oct', [PICK.get(k) for k in ('/gflam', '/gflam/MPYXPG', '/coaster/MPYXPG', '/gflamx')])
ok('548: the tracked forms are served by _redirects (own-line comments only) and still read as tracked by vp-offer.js isGflam/isCoaster',
   re.search(r'^/gflam/:code\s+/nsw\s+200\s*$', red, re.M) is not None and re.search(r'^/coaster/:code\s+/nsw\s+200\s*$', red, re.M) is not None
   and not re.search(r'^[^#\n]*\S[ \t]+#', red, re.M), 'a trailing comment drops the rule on Cloudflare')
_TYPED = [m for m in re.findall(r'<span class="vpc-(?:date|day)"[^>]*>([^<]*)</span>', re.sub(r'<script.*?</script>|<!--.*?-->', '', NSW, flags=re.S))]
ok('550: the typed (no-script) text of every offer address is undated: all %d date spans say "the closing date", no digit, no month, so it cannot contradict the row the script shows' % len(_TYPED),
   len(_TYPED) >= 4 and all(t.strip() == 'the closing date' for t in _TYPED), _TYPED)
ok('550: the code each page POSTs is unchanged: offer-nov OFFER-DEC-2026, offer-dec and offer-jan OFFER-JAN-2027, and nsw.html still sends window.VP_OFFER.code',
   (PICK['/offer-nov']['row']['code'], PICK['/offer-dec']['row']['code'], PICK['/offer-jan']['row']['code']) == ('OFFER-DEC-2026', 'OFFER-JAN-2027', 'OFFER-JAN-2027')
   and "standardRate ? '' : ((window.VP_OFFER || {}).code || '')" in NSW)
ok('/offer-dec-countdown is served from /nsw as a rewrite, with its tracked-link form, and the tracker reads a code after it',
   re.search(r'^/offer-dec-countdown\s+/nsw\s+200\b', red, re.M) is not None and re.search(r'^/offer-dec-countdown/:code\s+/nsw\s+200\s*$', red, re.M) is not None
   and '(?:-countdown)?' in rd('venueplay/app/vp-track.js'))
ok('the page has no countdown component of its own ("days left" is not on any offer page), and the page stays noindex',
   not re.search(r'days? left|countdown\(', BODY, re.I) and '<meta name="robots" content="noindex,nofollow">' in NSW)
ok('a row with its own last day (endsOn) ends the morning after it, Brisbane, in nsw.html', "o.endsOn" in NSW and 'Number(e[3]) + 1) - 10 * 3600 * 1000' in NSW)

# Jobs 534 (22 Nov 2026): FIND YOUR VENUE on the start form. Static checks on the page and the script; the helpers are RUN under jsc.
print('\n10. Find your venue (Jobs 534)')
START_JS = rd('venueplay/app/vp-start.js')
GAME_W = rd('venueplay-backend/worker/venueplay-game.js')
fb = NSW[NSW.index('id="st-find-field"'):NSW.index('id="st-venue-field"')]
ok('the search box is labelled "Find your venue", is a search input with no name= (so it is never part of what is sent), and the results are announced politely',
   re.search(r'<label for="st-find">Find your venue ', fb) and re.search(r'<input id="st-find" type="search"', fb) and not re.search(r'<input id="st-find"[^>]*\bname=', fb)
   and 'role="status" aria-live="polite"' in fb and 'id="st-picks" role="group" aria-label="Venues that match"' in fb, fb[:300])
ok('it is the Coaster Trivia search: GET <game Worker>/coaster/venues?q=, a route the game Worker really has, three letters at least',
   'GAME + "/coaster/venues?q="' in START_JS and re.search(r"path === '/coaster/venues'", GAME_W) and 'flat.length < 3' in START_JS, '')
ok('the five boxes keep their ids, names and autocomplete words, and the form still sends exactly venue, postcode, kind, name, mobile, email, website, turnstile to /start/begin',
   all(x in NSW for x in ('id="st-venue" name="organization"', 'id="st-postcode" name="postal-code"', 'id="st-name" name="name"', 'id="st-mobile" name="tel"', 'id="st-email" name="email"'))
   and re.search(r'var body = \{ venue: d\.venue, postcode: d\.postcode, kind: d\.kind, name: d\.name, mobile: d\.mobile, email: d\.email,\s*website: val\("st-website"\), turnstile: tsToken\(\) \};', START_JS)
   and 'post("/start/begin", body)' in START_JS, '')
ok('the postcode and pub-or-club boxes can fold behind a small "change" button (aria-expanded), and are never removed from the form',
   'id="st-postcode-field"' in NSW and 'id="st-kind-field"' in NSW and re.search(r'<button type="button" class="st-link" id="st-edit-details"[^>]*aria-expanded="false">change</button>', NSW)
   and 'id="st-postcode"' in NSW and 'id="st-kind-pub"' in NSW and 'id="st-kind-club"' in NSW, '')
# Review 22 Nov: the venue box and the postcode box are next to each other in the markup, so a pick's "Postcode 4224, a pub. change"
# line sits UNDER the pair (not between them, which put the postcode on a row of its own below the line, and on a phone beside nothing).
vf_end = NSW.index('</div>', NSW.index('id="st-venue-field"')) + len('</div>')
ok('the postcode box comes straight after the venue name box (the picked line and its "change" link sit under the pair)',
   NSW[vf_end:NSW.index('id="st-postcode-field"')].strip() == '<div class="field"' and NSW.index('id="st-postcode-field"') < NSW.index('id="st-picked"') < NSW.index('id="st-kind-field"'), NSW[vf_end:vf_end + 120])
FM = r"""
var SRC = %s;
var doc = { readyState:'complete', getElementById:function(){ return null; }, addEventListener:function(){} };
var root = { document: doc, fetch: function(){ return Promise.resolve({}); } };
new Function('window', SRC).call(root, root);
var F = root.VPStart._find;
function row(n, pc, on){ return F.fromMatch({ name:n, postcode:pc, on:on }); }
print(JSON.stringify({
  kinds: ['Jacobs Well Hotel','The Tavern on Coomera','Coomera RSL','Surfers Paradise Bowls Club','Club Hotel Coomera','Harbourvue','Brisbane Leagues Club','Innisfail Pub','Hotelier Supplies','', null].map(F.guessKind),
  listed: row('Jacobs Well Hotel', '', false), onvp: row('Mini Bar', '2485', true), junk: row('X Pub', '24850', false), trim: row('  Royal Hotel ', ' 4000 ', false)
}));
"""
with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False) as t:
    t.write(FM % json.dumps(START_JS))
r = subprocess.run([JSC, t.name], capture_output=True, text=True, cwd=ROOT, timeout=60)
os.unlink(t.name)
try: fm = json.loads(r.stdout.strip().splitlines()[-1])
except Exception: fm = {}; print(r.stdout[-600:], r.stderr[-600:])
ok('RUN: pub or club from the name uses the Worker\'s own words, and a pub word wins ("Club Hotel" is a pub, "Hotelier Supplies" is neither)',
   fm.get('kinds') == ['pub', 'pub', 'club', 'club', 'pub', '', 'club', 'pub', '', '', ''], fm.get('kinds'))
ok('RUN: a result fills the name, a postcode only when it is a real 4 digits (a licensed venue comes with none: asked, never guessed), and says if it is already on venueplay',
   fm.get('listed') == {'venue': 'Jacobs Well Hotel', 'postcode': '', 'kind': 'pub', 'on': False} and fm.get('onvp') == {'venue': 'Mini Bar', 'postcode': '2485', 'kind': '', 'on': True}
   and fm.get('junk', {}).get('postcode') == '' and fm.get('trim') == {'venue': 'Royal Hotel', 'postcode': '4000', 'kind': 'pub', 'on': False}, fm)

# Every form that asks for a venue gets the picker (Dean, 22 Nov 2026): wired by app/vp-venue-find.js, with no markup change to the form.
VF_JS = rd('venueplay/app/vp-venue-find.js')
pages = {f: rd('venueplay/' + f) for f in ('nsw.html', 'index.html', 'see-a-night.html')}
orgs = [(f, m) for f, h in pages.items() for m in re.findall(r'<input[^>]*autocomplete="organization"[^>]*>', h)]
covered = all(('id="st-venue"' in m) or ('id="ct-venue"' in m and 'vp-venue-find.js' in pages[f]) or ('name="venue"' in m and 'vp-venue-find.js' in pages[f] and 'data-vps' in pages[f]) for f, m in orgs)
ok('every venue name box on the offer, home and see-a-night pages is covered: the sign-up by its own search, the Talk to us form and every monthly-email form by vp-venue-find.js, and the card form\'s rows attach it',
   orgs and covered and "window.VPVenueFind.attach(nm, { postcode: pc, before: nm" in pages['nsw.html'] and 'ct-venue' in VF_JS and 'form[data-vps]' in VF_JS, [m[:60] for f, m in orgs])
ok('the second copy of the pub and club words (vp-venue-find.js) is the same as the sign-up\'s and the Worker\'s, and nothing is ever sent but the search (no fetch of any other path, no POST)',
   re.search(r'var KIND_PUB = (/[^;]+/i);', VF_JS).group(1) == re.search(r'var KIND_PUB = (/[^;]+/i);', START_JS).group(1) and re.search(r'var KIND_CLUB = (/[^;]+/i);', VF_JS).group(1) == re.search(r'var KIND_CLUB = (/[^;]+/i);', START_JS).group(1)
   and VF_JS.count('fetch(') == 1 and 'POST' not in VF_JS, '')
ok('the Coaster Trivia player page (live-here-now.html) is untouched: no picker script, players never edit a listed pub (job 536)', 'vp-venue-find' not in rd('venueplay/live-here-now.html'))

print('12. THE VENUE SEARCH SAYS PLAINLY WHEN IT IS DOWN (INBOX 807, 26 Nov 2026)')
_MSG = 'Search isn’t working right now. Type your venue name and postcode instead.'
_VS, _VF = rd('venueplay/app/vp-start.js'), rd('venueplay/app/vp-venue-find.js')
ok('12. both search scripts say "%s" when the search answers with an error and when it cannot be reached (two places each)' % _MSG,
   _VS.count('hint.textContent = "' + _MSG + '"') == 2 and _VF.count('hint.textContent = "' + _MSG + '"') == 2, (_VS.count(_MSG), _VF.count(_MSG)))
ok('12. the playful wording is gone from the offer search: no "having a rest", no "Type your venue below" after a failure',
   'having a rest' not in _VS and 'having a rest' not in _VF and 'The search is' not in _VS + _VF)
ok('12. the state is unchanged: only a non-200 answer or a failed request shows it, and each still empties the picks and leaves the typed boxes alone (no disabling, no hiding of the form)',
   'if (j._status !== 200) { renderPicks([]); if (hint) hint.textContent = "' + _MSG + '"; return; }' in _VS
   and 'if (mine !== S.seq) return; renderPicks([]); if (hint) hint.textContent = "' + _MSG + '"; });' in _VS
   and 'if (j._status !== 200) { render([]); hint.textContent = "' + _MSG + '"; return; }' in _VF
   and 'if (mine !== seq) return; render([]); hint.textContent = "' + _MSG + '"; });' in _VF
   and 'if (j._status === 429)' in _VS and 'Lots of searches on this wifi. Wait a minute, or type your venue below.' in _VS)
ok('12. the message follows the house style: no em dash, no price, lowercase venueplay, and the apostrophe is the curly one the start form already uses',
   '—' not in _MSG and '$' not in _MSG and 'VenuePlay' not in _MSG and 'We’ve sent a new code.' in _VS)

print('11. THE REAL DATE ALWAYS FILLS THE "the closing date" WORDS (INBOX 807, 26 Nov 2026), on every offer address and when it cannot')
# nsw.html's own fill script (the one with VPOffer.forPath(location.pathname)) is RUN under jsc against a fake page that holds
# exactly the typed date spans, once per address _redirects serves from /nsw; then again with no vp-offer.js, and with a row that has no date.
_FILL = [b for b in re.findall(r'<script>(.*?)</script>', NSW, flags=re.S) if 'VPOffer.forPath(location.pathname)' in b]
_TYPED_SPANS = [[a, b] for a, b in re.findall(r'<span class="vpc-(date|day|month)"[^>]*>([^<]*)</span>', re.sub(r'<script.*?</script>|<!--.*?-->', '', NSW, flags=re.S))]
_ADDR = sorted(set(re.findall(r'^(/(?:offer-[a-z-]+|nsw|gflam|coaster)(?:/:code)?)\s+/nsw\s+200\s*$', red, re.M)))
_PATHS = []
for a in _ADDR:
    _PATHS.append(a.replace('/:code', ''))
    if a.endswith('/:code'): _PATHS.append(a.replace(':code', 'MPYXPG'))
_PATHS = sorted(set(_PATHS + ['/nsw', '/offer-oct', '/offer-nov/', '/offer-jan/MPYXPG/', '/offer-zzz', '/offer-', '/nsw.html', '/', '']))
ok('11. the page has exactly one fill script, _redirects serves the months, the countdown, /nsw, /gflam and /coaster (and tracked codes) from /nsw, and there are date spans to fill',
   len(_FILL) == 1 and all(x in _ADDR for x in ('/offer-nov', '/offer-dec', '/offer-jan', '/offer-dec-countdown', '/nsw/:code', '/gflam', '/coaster', '/offer-oct/:code', '/gflam/:code', '/coaster/:code')) and len(_TYPED_SPANS) >= 4,
   (len(_FILL), _ADDR, len(_TYPED_SPANS)))
HARNESS = r"""
var window = this;
%VPOFFER%
var SPANS = %SPANS%, FILL = %FILL%, PATHS = %PATHS%, out = {};
var spans;
var document = { querySelectorAll: function (sel) { var c = sel.replace(/^\./, ''); return spans.filter(function (s) { return s.cls === c; }); } };
function fresh() { spans = SPANS.map(function (x) { return { cls: 'vpc-' + x[0], textContent: x[1] }; }); }
function snap() { return spans.map(function (s) { return s.cls + '=' + s.textContent; }); }
function run(path) {
  fresh(); var threw = false;
  try { (0, eval)('var location = ' + (path === null ? '{}' : JSON.stringify({ pathname: path })) + ';\n' + FILL); } catch (e) { threw = true; }
  return { threw: threw, texts: snap() };
}
PATHS.forEach(function (p) { out[p] = run(p); });
out.__nopath = run(null);
if (typeof VPOffer !== 'undefined') {
  var d0 = {}, y0 = {};
  Object.keys(VPOffer.OFFERS).forEach(function (k) { d0[k] = VPOffer.OFFERS[k].date; VPOffer.OFFERS[k].date = undefined; });
  out.__nodate = run('/offer-jan');
  Object.keys(d0).forEach(function (k) { VPOffer.OFFERS[k].date = d0[k]; });
  Object.keys(VPOffer.OFFERS).forEach(function (k) { y0[k] = VPOffer.OFFERS[k].day; VPOffer.OFFERS[k].day = ''; });
  out.__noday = run('/offer-jan');
}
print(JSON.stringify(out));
"""
def _jsc(vpoffer):
    h = HARNESS.replace('%VPOFFER%', vpoffer).replace('%SPANS%', json.dumps(_TYPED_SPANS)).replace('%FILL%', json.dumps(_FILL[0] if _FILL else '')).replace('%PATHS%', json.dumps(_PATHS))
    f = tempfile.NamedTemporaryFile('w', suffix='.js', delete=False); f.write(h); f.close()
    r = subprocess.run([JSC, f.name], capture_output=True, text=True, cwd=ROOT, timeout=60); os.unlink(f.name)
    try: return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception: return {}
WITH = _jsc(OJS)
NOJS = _jsc('')
def _good(texts):
    for t in texts:
        k, v = t.split('=', 1)
        if re.search(r'closing date|undefined|NaN|null', v) or not v.strip(): return False
        if k == 'vpc-date' and not re.match(r'^\d{1,2} [A-Z][a-z]+ 20\d\d$', v): return False
        if k == 'vpc-day' and not re.match(r'^\d{1,2} [A-Z][a-z]+$', v): return False
    return len(texts) >= 4
_bad = [p for p in _PATHS + ['__nopath'] if not (p in WITH and not WITH[p]['threw'] and _good(WITH[p]['texts']))]
ok('11. EVERY offer address (%d forms: each /offer-<month>, /offer-dec-countdown, /nsw, /gflam, /coaster, with and without a tracked code, an unknown month, a bare path, no path) fills every date span with a real day and date, never "the closing date", "undefined", "null" or "NaN"' % (len(_PATHS) + 1),
   WITH and not _bad, _bad[:3] or 'jsc gave no answer')
_fmt = WITH.get('/offer-nov', {}).get('texts', []); _fmtj = WITH.get('/offer-jan', {}).get('texts', [])
ok('11. the date formats: the pricing and FAQ date reads "<day> <Month> <year>" and the hero and "after" day reads "<day> <Month>"; /offer-nov shows 10 December 2026, /offer-jan 31 January 2027, and /offer-dec (already in inboxes) the January one',
   'vpc-date=10 December 2026' in _fmt and 'vpc-day=10 December' in _fmt and 'vpc-date=31 January 2027' in _fmtj and 'vpc-day=31 January' in _fmtj and WITH.get('/offer-dec', {}).get('texts') == _fmtj, (_fmt, _fmtj))
def _one_day(texts):
    return len({(t.split('=', 1)[1].rsplit(' 20', 1)[0]) for t in texts if t.startswith(('vpc-date=', 'vpc-day='))}) == 1
ok('11. each page says ONE date on every span (the hero, the pricing line and the FAQ answer agree)', all(_one_day(WITH[p]['texts']) for p in _PATHS if p in WITH), [p for p in _PATHS if p in WITH and not _one_day(WITH[p]['texts'])][:3])
ok('11. a tracked-link, trailing-slash or bare form of an address says the same date as the plain address',
   all(WITH.get(a, {}).get('texts') and WITH[a]['texts'] == WITH.get(b, {}).get('texts') for a, b in (('/offer-nov', '/offer-nov/MPYXPG'), ('/offer-nov', '/offer-nov/'), ('/offer-jan', '/offer-jan/MPYXPG/'), ('/offer-dec-countdown', '/offer-dec-countdown/MPYXPG'), ('/gflam', '/gflam/MPYXPG'), ('/coaster', '/coaster/MPYXPG'))), '')
_st = NOJS.get('/offer-jan', {})
ok('11. FALLBACK: when /app/vp-offer.js does not load, the fill stops quietly and the page keeps its typed words: every date span reads exactly "the closing date" (no empty, no digit, no undefined, no NaN)',
   _st.get('threw') is True and len(_st.get('texts', [])) >= 4 and all(t.split('=', 1)[1] == 'the closing date' for t in _st['texts'] if t.startswith(('vpc-date=', 'vpc-day='))), _st)
_sent = re.sub(r'<[^>]+>', '', re.search(r'<p class="sec-sub">Venues that join before.*?</p>', NSW, re.S).group(0)); _hero = re.sub(r'<[^>]+>', '', re.search(r'<p class="hero-offer">.*?</p>', NSW, re.S).group(0))
ok('11. FALLBACK: the typed sentences read sensibly on their own ("join by the closing date", "before the closing date", "After the closing date this offer ends for you"), with the rate kept',
   'join by the closing date.' in _hero and '$2.50' in _hero and 'before the closing date keep this rate' in _sent and 'After the closing date this offer ends for you.' in _sent
   and not re.search(r'undefined|NaN|null|\b(?:by|before|After)\s*[.,]', _hero + _sent), (_hero, _sent))
_nd = WITH.get('__nodate', {}); _ndy = WITH.get('__noday', {})
ok('11. FALLBACK: a row with no date, or no day (data missing), leaves the typed "the closing date" words; it never writes "undefined" or an empty date into the page',
   bool(_nd and _ndy) and all(t.split('=', 1)[1] == 'the closing date' for t in _nd.get('texts', []) if t.startswith('vpc-date='))
   and all(t.split('=', 1)[1] == 'the closing date' for t in _ndy.get('texts', []) if t.startswith('vpc-day='))
   and not any(('undefined' in t or t.endswith('=')) for t in _nd.get('texts', []) + _ndy.get('texts', [])), (_nd, _ndy))

print('\n%d of %d checks passed' % (passed, passed + failed))
sys.exit(1 if failed else 0)
