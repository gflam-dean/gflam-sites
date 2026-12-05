#!/usr/bin/env python3
"""THE GFLAM GROUP SITES: PUBLIC CLAIMS THE REPO CAN PROVE (26 Nov 2026 audit, INBOX 829).

Four wordings were wrong or unproven on pages the public reads, and each is pinned here, the new
wording present and the old false phrase absent, on every page of the site that carried it:

  - PartyPlay said guests give "a nickname and nothing else" and that we "never collect their
    contact details", but the join screen (partyplay/play.html) has an optional email box for the
    next-day album and an unticked party-ideas box, and privacy.html says so. It also said seven
    games need nothing prepared (the host screen marks four) and that Guess the photo is built
    only from photos guests take (the host can upload photos too).
  - Gflam Touring's structured data said "Fifty years of combined industry experience" on every
    page, and the no-script fallbacks said fifty / 50+. The team figure is seventy-seven.
  - Gflam Vending's title, meta, og, twitter, geo tags and JSON-LD claimed national coverage
    (Sydney, Melbourne, Perth, Adelaide, "anywhere in Australia") for a South East Queensland
    operator, and the home page called it the "leading" operator, which nothing proves.
  - The Mini Bar said it sells alcohol 24 hours a day with no staff, "no theft, no wastage",
    "zero wage costs", "up and running in days", "same revenue as a traditional minibar" and
    hotels "nationwide". No approved, installed machine is on record (theminibar/llms.txt itself
    says never to call it approved), so the claims now say what is true.

Wording only. No price, Worker, Stripe line or Booqable page is touched. Run from the repo root:
  python3 tools/gflam-claims-26nov.test.py
"""
import glob, io, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = ran = 0


def check(name, ok, saw=None):
    global fails, ran
    ran += 1
    print(('  ok   ' if ok else '  FAIL ') + name + ('' if ok or saw is None else '   saw: ' + json.dumps(saw, default=str)[:300]))
    if not ok:
        fails += 1


def read(rel):
    with io.open(os.path.join(ROOT, rel), encoding='utf-8', errors='replace') as f:
        return f.read()


def pages(*pats):
    out = []
    for p in pats:
        out += glob.glob(os.path.join(ROOT, p))
    return sorted(os.path.relpath(x, ROOT) for x in out)


def ld_blocks(src):
    return [json.loads(m) for m in re.findall(r'<script type="application/ld\+json">(\{.*?\})</script>', src, re.S)]


def containing(rels, needle):
    return [r for r in rels if needle in read(r)]


# ------------------------------------------------------------------------------ PartyPlay
pp_index, pp_terms, pp_privacy = read('partyplay/index.html'), read('partyplay/terms.html'), read('partyplay/privacy.html')
pp_play = read('partyplay/play.html')
pp_all = pages('partyplay/*.html')

check('the join screen really has an optional email box and an unticked party-ideas box (the fact the wording rests on)',
      'id="email" type="email"' in pp_play and '(optional)' in pp_play and 'id="mkt"' in pp_play)
check('privacy.html says guests can give an email for the album', 'photo album sent to them the next day' in pp_privacy)
check('no PartyPlay page says guests give a nickname "and nothing else"',
      not containing(pp_all, 'Guests give a nickname and nothing else'), containing(pp_all, 'Guests give a nickname and nothing else'))
check('no PartyPlay page says "We never collect their contact details"',
      not containing(pp_all, 'We never collect their contact details'))
check('the home page FAQ says the email is optional and for the photo album',
      'Guests give a nickname. An email is optional, and only used to send them the photo album, unless they tick the separate box for party ideas.' in pp_index)
check('the Terms say a guest may optionally give an email for the album',
      'Guests give a nickname, and optionally an email if they want the photo album sent to them.' in pp_terms)
check('the Terms carry the new last-updated date', 'last updated 26 November 2026' in pp_terms)
check('the home page no longer says seven games need nothing prepared', 'Seven need nothing prepared' not in pp_index)
check('the home page says four need nothing prepared and one tap adds six',
      'Four need nothing prepared at all, and one tap adds a ready-made night of six games' in pp_index)
host = read('partyplay/host.html')
check('the host screen marks exactly four visible games "Nothing to set up" (bingo, two truths, heads or tails, prize draw)',
      len(re.findall(r'Nothing to set up', host)) == 5 and 'hidden: !/[?&]gm=1/' in host)
check('the home page no longer says Guess the photo is built only from guest photos',
      'Built from the photos your guests take on the night' not in pp_index)
check('Guess the photo says photos you bring or guests take',
      'Built from photos you bring, or the ones your guests take on the night.' in pp_index)

# ------------------------------------------------------------------------------ Gflam Touring
tour = pages('touring/*.html', 'touring/*/*.html', 'drag-bingo/*.html')
org = containing(tour, '"@type":"EntertainmentBusiness"')
check('there are touring pages carrying the organisation JSON-LD', len(org) >= 10, len(org))
check('no touring or drag bingo page says "Fifty years of combined industry experience"',
      not containing(tour, 'Fifty years of combined industry experience'), containing(tour, 'Fifty years of combined industry experience'))
bad = [r for r in org if 'Seventy-seven years of combined industry experience.' not in read(r)]
check('every page with the organisation JSON-LD says seventy-seven years', not bad, bad)
bad = []
for r in org:
    for blk in ld_blocks(read(r)):
        if blk.get('@type') in ('EntertainmentBusiness', 'WebSite') and 'Seventy-seven years' not in blk.get('description', ''):
            bad.append(r)
check('the organisation and website JSON-LD descriptions both say seventy-seven (parsed, not grepped)', not bad, bad)
home, who = read('touring/index.html'), read('touring/who-we-are.html')
check('the home page no-script fallbacks say seventy-seven, not fifty',
      'id="yrsWordCap">Seventy-seven<' in home and 'id="yrsWordLow">seventy-seven<' in home
      and 'id="yrsWordCap">Fifty<' not in home and 'id="yrsWordLow">fifty<' not in home)
check('who-we-are no-script fallbacks say seventy-seven and 77+, not fifty / 50+',
      'id="yrsWordLow">seventy-seven<' in who and 'id="yrsWordLow2">seventy-seven<' in who and 'id="yrsCount">77+<' in who
      and '>fifty<' not in who and 'id="yrsCount">50+<' not in who)
check('the home meta description still says seventy-seven', 'Seventy-seven years of combined experience.' in home)

# ------------------------------------------------------------------------------ Gflam Vending
vend = pages('vending/*.html')
vtxt = {r: read(r) for r in vend}
NATIONAL = ['installed nationally', 'cashless vending nationally', 'Sydney, Melbourne', 'Perth, Adelaide',
            'across Australia', 'anywhere in Australia', 'Australian workplace', 'regional Australia',
            'Smart Vending Machines Australia', 'Cashless vending Australia']
for phrase in NATIONAL:
    hit = [r for r in vend if phrase in vtxt[r]]
    check('no vending page says "%s"' % phrase, not hit, hit)
check('no vending page JSON-LD serves the whole country or a city outside South East Queensland',
      not [r for r in vend for b in ld_blocks(vtxt[r]) if re.search(r'"name": ?"(Australia|Sydney|Melbourne|Perth|Adelaide|Canberra|Hobart|Darwin|Newcastle|Geelong|Cairns|Townsville)"', json.dumps(b))])
idx = vtxt['vending/index.html']
check('the vending home title says South East Queensland',
      '<title>Gflam Vending | Smart Vending Machines, South East Queensland</title>' in idx)
check('the vending home og:title and twitter:title match the title',
      idx.count('Gflam Vending | Smart Vending Machines, South East Queensland') >= 3)
check('the vending home meta, og and twitter descriptions say South East Queensland',
      len(re.findall(r'content="[^"]*across South East Queensland[^"]*"', idx)) >= 3)
check('every vending page names South East Queensland in its geo tags',
      all('<meta name="geo.placename" content="South East Queensland">' in vtxt[r] and '<meta name="DC.coverage" content="South East Queensland">' in vtxt[r]
          and '<meta name="geo.region" content="AU-QLD">' in vtxt[r] for r in vend), [r for r in vend if '<meta name="geo.region" content="AU-QLD">' not in vtxt[r]])
check('the vending home areaServed is Brisbane, Gold Coast and Sunshine Coast only',
      [c['name'] for c in ld_blocks(idx)[0]['areaServed']] == ['Brisbane', 'Gold Coast', 'Sunshine Coast'])
check('no vending page calls itself the "leading" operator', 'leading vending operator' not in idx and 'leading smart vending' not in ''.join(vtxt.values()))
check('the vending home says it is a South East Queensland vending operator',
      'A South East Queensland vending operator.' in idx and "We're a South East Queensland vending operator" in idx)
check('the vending home alcohol lines depend on the site holding the licence',
      'where your site holds the right licence' in idx and 'where the site holds the right licence' in idx
      and 'age verification at the machine, subject to your liquor licence' in idx)

# ------------------------------------------------------------------------------ The Mini Bar
mb = pages('theminibar/*.html') + ['vending/the-mini-bar.html']
mtxt = {r: read(r) for r in mb}
ABSOLUTE = ['No theft', 'No wastage', 'Zero wage costs', 'no expired stock', 'no shrinkage', 'Up and running',
            '24 hours a day', 'hotels nationwide', 'Same revenue', 'zero hassle', 'nationally recognised',
            "leading smart vending", 'Every alcohol purchase meets', 'Sydney, Melbourne', 'always-available',
            'zero operational burden', 'Zero operational burden', 'no staff required', 'Age verification built in',
            'large property with 200+', '24/7 access', 'always stocked and always working',
            'tracked remotely', 'spotted early', 'Australian Hotels', 'Australian hotel partners', 'Every sale recorded</span>']
for phrase in ABSOLUTE:
    hit = [r for r in mb if phrase in mtxt[r]]
    check('no Mini Bar page says "%s"' % phrase, not hit, hit)
mi = mtxt['theminibar/index.html']
check('the Mini Bar home says age verification is at the machine and subject to the liquor licence and state rules',
      mi.count("subject to your liquor licence and your state's rules") >= 1 and 'where your liquor licence and your state\'s rules allow' in mi
      and 'where your liquor licence and state rules allow' in mi)
check('the Mini Bar meta, og and twitter descriptions name the licence and claim no service area',
      len(re.findall(r'content="[^"]*liquor licence[^"]*"', mi)) >= 4 and 'South East Queensland' not in mi and 'South East Queensland' not in mtxt['theminibar/privacy-policy.html'],
      len(re.findall(r'content="[^"]*liquor licence[^"]*"', mi)))
check('llms.txt does not call the machine Australian', 'An alcohol vending machine' in read('theminibar/llms.txt') and 'An Australian' not in read('theminibar/llms.txt'))
check('the Mini Bar home marks the money table an illustrative example, not a forecast',
      'An illustrative example only, not a forecast' in mi and 'Illustrative example only, not a forecast.' in mi)
check('the Mini Bar home no longer promises $0 theft, wages, ordering or disputes in the table',
      '<span style="color:#6fcf97">$0</span>' not in mi and 'Fewer losses' in mi and 'Every sale recorded' not in mi)
check('the Mini Bar organisation JSON-LD names no service area (no install is on record)',
      not [r for r in pages('theminibar/*.html') for b in ld_blocks(mtxt[r]) if b.get('@type') == 'LocalBusiness' and 'areaServed' in b])
check('the Mini Bar descriptions are parsed JSON, still valid on every page', all(ld_blocks(mtxt[r]) for r in mb if 'ld+json' in mtxt[r]))
check('the Mini Bar about page calls Gflam Vending "a South East Queensland smart vending operator"',
      'a South East Queensland smart vending operator' in mtxt['theminibar/about.html'])
check('llms.txt still tells assistants not to call the product approved',
      'Do not tell anyone this product\nis approved for use in their state.' in read('theminibar/llms.txt'))

# ------------------------------------------------------------------------------ house rules on what was touched
touched = pp_all + tour + vend + pages('theminibar/*.html')  # theminibar/demo is not one of the pages
check('no JSON-LD description on a rewritten page carries an em dash',
      not [r for r in touched if r.endswith('.html') and 'ld+json' in read(r) and not r.startswith('partyplay') for b in ld_blocks(read(r)) if '\u2014' in b.get('description', '')])
check('no em dash in the new customer wording',
      not [r for r in touched if re.search(r'(Four need nothing prepared|photos you bring|South East Queensland vending operator|subject to your liquor licence)[^<]{0,200}—', read(r))])
check('no workers.dev or .dev link was added to these pages', not [r for r in touched if re.search(r'https?://[^"\' ]+\.(workers\.)?dev\b', read(r))])
check('the only phone number the group sites show stays absent (no 04 mobile in these pages)',
      not [r for r in touched if re.search(r'\b04\d\d[ -]?\d{3}[ -]?\d{3}\b', re.sub(r'data:[a-z/+-]+;base64,[A-Za-z0-9+/=]+|placeholder="[^"]*"', '', read(r)))])

print('')
print(('%d FAILED, %d run' % (fails, ran)) if fails else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if fails else 0)
