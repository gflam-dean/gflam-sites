#!/usr/bin/env python3
"""Build the themed trivia pages (Jobs row 267, 18 Nov 2026).

One template, one theme list, six static pages in venueplay/:
  trivia-themes.html (the list) and christmas-, music-, sports-, 80s-90s-, aussie-trivia.html.
They are search pages for venues looking for "christmas trivia night" and the like, so every page
ends at the home page sign-up, tagged utm_source=seo&utm_medium=theme-page.

EVERY CLAIM IS TRUE ON main TODAY (efc35a34), checked in the code, not remembered:
  - "Search a topic" in the trivia builder (venueplay/app/trivia/builder.html, Worker
    handleTriviaSearch): matches the topic in the question text or its category.
  - "Create your own" questions with a picture (builder ownImg). They play at the venue straight
    away; terms.html section 8 says a copy comes to us and may join the shared bank, so the pages
    never say a venue's questions stay with the venue.
  - Library questions can be swapped (Worker /host/trivia/questions/swap).
  - Teams answer on their phones, no app; the leaderboard is on the TV.
  - Musical bingo playlists named here exist in venueplay/data/musical-library.json
    (80s, 90s, Aussie, Pub Classics). There is NO Christmas playlist, so the Christmas page
    does not offer one.
  - The search words are counted against the master bank on main,
    venueplay-backend/data/trivia-library.json (32,793 q), with --count. Two counts per round:
      live:     what the Worker returns, a substring match on question text + category
                (handleTriviaSearch, ILIKE *word*), so "carol" also finds Carolina;
      on theme: the live hits where the word starts a word and none of the round's exclusions
                match (so "band" does not count husband, bandit or bandicoot).
    A round passes only with 30+ on-theme hits AND 85%+ of live hits on theme, so the 20
    random questions a host gets are truly on theme. --count prints the counts and three
    on-theme sample questions per round and exits 1 if any round fails.
    Counts 18 Nov 2026 (live / on theme): christmas 172/172, festival 270/270, holiday 116/116,
    beach 243/242, band 866/770, singer 335/335, album 339/339, song 349/344, cricket 332/332,
    afl 195/193, tennis 266/266, olympic 482/482, 80s 237/237, 90s 300/300, neighbours 79/79,
    slang 318/317, prime minister 163/163, melbourne cup 143/143, australia 5401/5401.
    Dropped 18 Nov after review 267: "carol" (15 of 31 whole words, mostly A Christmas Carol and
    Carolina) and "summer" (49 of 151 were Summer Olympics). No counts are printed on the pages.
No price, no offer, no phone number, no artist names.
NO ROUNDS (consistency check, 18 Nov 2026): the trivia builder has no rounds, questions play in a random
order on the night (builder.html), so no page promises a round or a running order; build() refuses one.
The header, footer and share meta are main's (venueplay/help.html), copied once into HEADER and FOOTER.
('rounds' below is only the name of the four search topics in the data.)

    python3 tools/build-trivia-theme-pages.py           # writes the six pages
    python3 tools/build-trivia-theme-pages.py --check   # exits 1 if a page differs from the template
    python3 tools/build-trivia-theme-pages.py --count   # recounts every search word on the master bank
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import html, io, json, os, random, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'venueplay')
BANK = os.path.join(ROOT, 'venueplay-backend', 'data', 'trivia-library.json')
SITE = 'https://venueplay.com.au'

THEMES = [
    {
        'slug': 'christmas-trivia',
        'name': 'Christmas trivia',
        'title': 'Christmas trivia night for pubs and clubs',
        'desc': 'Run a Christmas trivia night at your pub or club: festive questions on the TV, teams answer on their phones and the scoring is done for you.',
        'h1': ('Christmas trivia night,', 'sorted.'),
        'lede': 'A festive night your regulars will book a table for. Pull Christmas questions from our bank, add a few about your own town, and let the TV and the phones do the rest.',
        'rounds': [
            ('Christmas classics', 'christmas', 'Films, songs and traditions, all from one search.'),
            ('Festivals', 'festival', 'Festivals of light and celebrations from around the world.'),
            ('Holidays', 'holiday', 'Public holidays here and traditions around the world.'),
            ('Christmas at the beach', 'beach', 'Christmas down here is hot. Beaches, surf and coastal towns.', ('beachley',)),
        ],
        'tip': 'Add picture questions of your own: the venue’s tree, last year’s party, the staff in Christmas jumpers. Create your own takes a picture with any question.',
        'music': '',
    },
    {
        'slug': 'music-trivia',
        'name': 'Music trivia',
        'title': 'Music trivia night for pubs and clubs',
        'desc': 'Run a music trivia night at your pub or club: questions on bands, singers and albums on the TV, teams answer on their phones, scores done for you.',
        'h1': ('Music trivia night,', 'turned up.'),
        'lede': 'Bands, singers, albums and one-hit wonders. Build a whole night of music questions in a few taps, then follow it with musical bingo.',
        'rounds': [
            ('Name the band', 'band', 'From pub rock to stadium tours.', ('bandit', 'bandicoot', 'banded', 'bandage', 'bandt')),
            ('Singers', 'singer', 'Solo stars across the decades.'),
            ('Albums', 'album', 'Covers, titles and the year it dropped.'),
            ('Songs', 'song', 'Who sang it, and what came next.', ('songkran',)),
        ],
        'tip': 'Write a few questions about the bands who have played your venue. Questions you create are saved to your venue and play there straight away.',
        'music': 'Pair it with musical bingo: players mark the track when it drops, with ready-made playlists like Pub Classics, Rock and Pop.',
    },
    {
        'slug': 'sports-trivia',
        'name': 'Sports trivia',
        'title': 'Sports trivia night for pubs and clubs',
        'desc': 'Run a sports trivia night at your pub or club: footy, cricket, tennis and more on the TV, teams answer on their phones, scores done for you.',
        'h1': ('Sports trivia night,', 'game on.'),
        'lede': 'Footy, cricket, tennis and the big races. A sports night fills the room on the same nights the TV is already on the game.',
        'rounds': [
            ('Cricket', 'cricket', 'Tests, one-dayers and the summer of cricket.'),
            ('Footy', 'afl', 'Search afl or rugby for both codes.', ('afloat',)),
            ('Tennis', 'tennis', 'Grand slams and the greats.'),
            ('Gold medals', 'olympic', 'The big games, record breakers and the greats of the pool and track.'),
        ],
        'tip': 'Write a few questions on your own club: its premierships, its legends, its longest serving member. Questions you create are saved to your venue and play there straight away.',
        'music': '',
    },
    {
        'slug': '80s-90s-trivia',
        'name': '80s and 90s trivia',
        'title': '80s and 90s trivia night for pubs and clubs',
        'desc': 'Run an 80s and 90s trivia night at your pub or club: retro questions on the TV, teams answer on their phones, scores done for you.',
        'h1': ('80s and 90s trivia night,', 'totally.'),
        'lede': 'Big hair, mixtapes and the shows everyone watched after school. A retro night is an easy dress-up theme and an easy sell on social.',
        'rounds': [
            ('The 80s', '80s', 'Search 80s, or 1980 for the decade by year.'),
            ('The 90s', '90s', 'Search 90s, or 1990 for the decade by year.'),
            ('Aussie TV', 'neighbours', 'The soaps that ran for decades.'),
            ('Number ones', 'song', 'Who sang it, and what year.', ('songkran',)),
        ],
        'tip': 'Ask teams to come dressed for the decade and put a photo of last year’s best costume in a picture question.',
        'music': 'Pair it with musical bingo: the 80s, 80s Rock and 90s playlists are ready to go.',
    },
    {
        'slug': 'aussie-trivia',
        'name': 'Aussie trivia',
        'title': 'Aussie trivia night for pubs and clubs',
        'desc': 'Run an Aussie trivia night at your pub or club: questions on Australia, its slang, sport and TV on the screen, teams answer on their phones.',
        'h1': ('Aussie trivia night,', 'fair dinkum.'),
        'lede': 'Slang, prime ministers, the Melbourne Cup and the shows we grew up on. The bank is fact-checked and Aussie-friendly, so a whole night of it is a few taps away.',
        'rounds': [
            ('Strine', 'slang', 'What does it mean, and where would you hear it.', ('boomslang',)),
            ('Prime ministers', 'prime minister', 'From Barton to now.'),
            ('The Melbourne Cup', 'melbourne cup', 'The first Tuesday in November: the horses, the jockeys and the winners.'),
            ('Australia', 'australia', 'Places, people and history.'),
        ],
        'tip': 'Add a few questions on your own town: the oldest pub, the local footy club, the street names. Questions you create are saved to your venue and play there straight away.',
        'music': 'Pair it with musical bingo: the Aussie playlist is ready to go.',
    },
]

UTM = 'utm_source=seo&utm_medium=theme-page&utm_campaign='

CSS = """  :root{--ink:#0A0A0B;--ink-3:#17171B;--pink:#FF1F8E;--white:#FFFFFF;--muted:#9A9AA4;--muted-2:#8E8E98;
    --line:rgba(255,255,255,0.08);--line-2:rgba(255,255,255,0.14);--glow:rgba(255,31,142,0.55);--maxw:1120px;
    --fs-xs:12px;--fs-sm:14px;--fs-base:16px;--fs-md:18px;--fs-lg:22px;--fs-xl:clamp(30px,4.4vw,52px);--fs-hero:clamp(36px,4.6vw,64px)}
  *{box-sizing:border-box;margin:0;padding:0}
  html{scroll-behavior:smooth;overflow-x:clip}
  body{background:var(--ink);color:var(--white);font-family:'Manrope',system-ui,sans-serif;line-height:1.55;-webkit-font-smoothing:antialiased;overflow-x:hidden}
  ::selection{background:var(--pink);color:#fff}
  a{color:inherit;text-decoration:none}
  .wrap{max-width:var(--maxw);margin:0 auto;padding:0 24px}
  .narrow{max-width:760px}
  header{position:sticky;top:0;z-index:50;backdrop-filter:saturate(140%) blur(14px);-webkit-backdrop-filter:saturate(140%) blur(14px);background:rgba(10,10,11,0.72);border-bottom:1px solid var(--line)}
  .nav{display:flex;align-items:center;justify-content:space-between;height:68px}
  .logo{display:flex;align-items:center;gap:13px}
  .logo svg{display:block;filter:drop-shadow(0 0 9px var(--glow))}
  .logo .word{font-family:'Hanken Grotesk',sans-serif;font-weight:800;font-size:var(--fs-lg);letter-spacing:-0.03em;color:#fff;line-height:1}
  .nav-links{display:flex;align-items:center;gap:28px;margin-left:auto;margin-right:24px}
  .nav-links a{font-size:var(--fs-sm);font-weight:600;color:var(--muted);transition:color .15s ease}
  .nav-links a:hover,.nav-links a[aria-current]{color:#fff}
  .foot-brand{display:flex;flex-direction:column;align-items:center;gap:9px;text-align:center}
  .powered{font-family:'Manrope',sans-serif;font-size:var(--fs-xs);color:var(--muted-2);text-transform:none}
  .powered b{color:var(--muted);font-weight:500}
  .foot-social{display:flex;gap:16px;justify-content:center;margin-top:16px}
  .foot-social a{display:inline-flex;color:var(--muted);transition:color .2s}
  .foot-social a:hover{color:var(--pink)}
  .foot-social svg{width:22px;height:22px}
  @media(max-width:760px){ .nav-links{display:none} .logo{min-height:44px} }   /* the logo link is a 44px tap on a phone; the header keeps its height (website audit, 13 Nov 2026) */
  .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-family:'Manrope',sans-serif;font-weight:700;font-size:var(--fs-base);border:0;cursor:pointer;border-radius:999px;padding:13px 24px;min-height:48px;transition:filter .15s ease,border-color .15s ease,color .15s ease}
  .btn-primary{background:var(--pink);color:#0A0A0B}
  .btn-primary:hover{filter:brightness(1.06)}
  .btn-ghost{background:transparent;color:#fff;border:1px solid var(--line-2)}
  .btn-ghost:hover{border-color:var(--pink);color:var(--pink)}
  .nav .btn{padding:10px 20px;font-size:var(--fs-sm);min-height:44px}
  .hero{padding:96px 0 80px}
  .label{font-size:var(--fs-sm);color:var(--muted);font-weight:600;margin-bottom:14px}
  .label a:hover{color:var(--pink)}
  h1{font-family:'Anton',sans-serif;font-weight:400;text-transform:uppercase;font-size:var(--fs-hero);line-height:.95;letter-spacing:.005em;max-width:18ch}
  h1 .accent{color:var(--pink)}
  .lede{margin-top:24px;max-width:54ch;font-size:var(--fs-md);color:#D8D8DD;font-weight:500}
  .hero-cta{margin-top:32px;display:flex;flex-wrap:wrap;gap:14px;align-items:center}
  .hero-cta.center{justify-content:center}
  .neon{height:2px;border:0;margin:0;background:var(--pink);box-shadow:0 0 7px var(--pink),0 0 18px var(--glow)}
  .sec{padding:80px 0}
  .sec-head{margin-bottom:36px}
  .sec-title{font-family:'Anton',sans-serif;text-transform:uppercase;font-weight:400;font-size:var(--fs-xl);line-height:1;letter-spacing:.01em}
  .sec-sub{margin-top:14px;color:var(--muted);font-size:var(--fs-md);max-width:60ch}
  .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
  .grid.three{grid-template-columns:repeat(3,minmax(0,1fr))}
  .card{background:var(--ink-3);border:1px solid var(--line);border-radius:16px;padding:24px;display:block}
  a.card:hover{border-color:var(--pink)}
  .card h3{font-family:'Hanken Grotesk',sans-serif;font-weight:800;font-size:var(--fs-lg);line-height:1.2;margin-bottom:8px}
  .card p{color:var(--muted);font-size:var(--fs-base)}
  .card .term{margin-top:12px;font-size:var(--fs-sm);color:var(--muted)}
  .card .term b{color:#fff;font-weight:700}
  .steps{list-style:none;counter-reset:s;display:grid;gap:14px;max-width:760px}
  .steps li{counter-increment:s;position:relative;padding:18px 20px 18px 64px;background:var(--ink-3);border:1px solid var(--line);border-radius:16px;color:var(--muted);font-size:var(--fs-base)}
  .steps li b{color:#fff;font-weight:700}
  .steps li::before{content:counter(s);position:absolute;left:20px;top:16px;width:30px;height:30px;border-radius:50%;background:var(--pink);color:#0A0A0B;font-family:'Hanken Grotesk',sans-serif;font-weight:800;font-size:var(--fs-base);display:flex;align-items:center;justify-content:center}
  .note{margin-top:24px;font-size:var(--fs-md);color:#D8D8DD;max-width:60ch}
  .q{border-bottom:1px solid var(--line);padding:18px 0}
  .q summary{cursor:pointer;font-family:'Hanken Grotesk',sans-serif;font-weight:700;font-size:var(--fs-md);list-style:none;min-height:24px}
  .q summary::-webkit-details-marker{display:none}
  .q summary::after{content:"+";float:right;color:var(--pink);font-weight:800;margin-left:12px}
  .q[open] summary::after{content:"\\2212"}
  .q .a{margin-top:10px;color:var(--muted);font-size:var(--fs-base);max-width:64ch}
  .q .a a{color:var(--pink)}
  .closer{font-family:'Hanken Grotesk',sans-serif;font-weight:800;font-size:var(--fs-lg);line-height:1.35;text-align:center;max-width:36ch;margin:0 auto}
  footer{border-top:1px solid var(--line);padding:54px 0 64px;margin-top:40px}
  .foot{display:flex;justify-content:space-between;align-items:center;gap:28px;flex-wrap:wrap}
  .foot-meta{font-family:'JetBrains Mono',monospace;font-size:var(--fs-xs);color:var(--muted);line-height:1.9;text-align:right}
  .foot-meta a:hover{color:var(--pink)}
  .foot-country{font-size:var(--fs-xs);color:var(--muted);margin-top:28px}
  @media (max-width:900px){ .grid.three{grid-template-columns:repeat(2,minmax(0,1fr))} }
  @media (max-width:640px){
    .wrap{padding:0 16px}
    .hero{padding:48px 0 44px}
    .sec{padding:48px 0}
    .grid,.grid.three{grid-template-columns:1fr}
    .hero-cta .btn{flex:1 1 100%}
    .foot{flex-direction:column;align-items:flex-start}
    .foot-meta{text-align:left}
  }"""

FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">\n'
         '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
         '<link href="https://fonts.googleapis.com/css2?family=Anton&family=Hanken+Grotesk:wght@400;500;700;800'
         '&family=Manrope:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">')

FOOTER = """<footer>
  <div class="wrap foot">
    <div>
      <div class="foot-brand">
        <img src="/logos/venueplay-primary.svg" alt="venueplay" style="height:46px;width:auto;max-width:230px;display:block">
      </div>
      <p class="powered" style="margin-top:14px"><span class="powered-by-text">powered by</span><img class="powered-by" src="/logos/gflam-mark-white.png" alt="Gflam" width="104" height="27"></p>
      <div class="foot-social"><a href="https://www.facebook.com/people/VenuePlay/61589892656207/" target="_blank" rel="noopener" aria-label="venueplay on Facebook" title="Facebook"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.5 1.6-1.5h1.7V4.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.1v2.4H7.6V14h2.8v8h3.1z"/></svg></a><a href="https://www.instagram.com/venueplay/" target="_blank" rel="noopener" aria-label="venueplay on Instagram" title="Instagram"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 7.4a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2zm0 7.6a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm5.9-7.8a1.1 1.1 0 1 1-2.2 0 1.1 1.1 0 0 1 2.2 0zM12 3.8c2.7 0 3 0 4 .1 1 0 1.5.2 1.9.3.5.2.8.4 1.2.8.4.4.6.7.8 1.2.1.4.3.9.3 1.9.1 1 .1 1.4.1 4s0 3-.1 4c0 1-.2 1.5-.3 1.9-.2.5-.4.8-.8 1.2-.4.4-.7.6-1.2.8-.4.1-.9.3-1.9.3-1 .1-1.4.1-4 .1s-3 0-4-.1c-1 0-1.5-.2-1.9-.3a3.2 3.2 0 0 1-1.2-.8 3.2 3.2 0 0 1-.8-1.2c-.1-.4-.3-.9-.3-1.9-.1-1-.1-1.4-.1-4s0-3 .1-4c0-1 .2-1.5.3-1.9.2-.5.4-.8.8-1.2.4-.4.7-.6 1.2-.8.4-.1.9-.3 1.9-.3 1-.1 1.4-.1 4-.1zM12 2c-2.7 0-3.1 0-4.1.1-1.1 0-1.8.2-2.4.5-.7.2-1.2.6-1.8 1.1-.5.6-.9 1.1-1.1 1.8-.3.6-.5 1.3-.5 2.4C2 8.9 2 9.3 2 12s0 3.1.1 4.1c0 1.1.2 1.8.5 2.4.2.7.6 1.2 1.1 1.8.6.5 1.1.9 1.8 1.1.6.3 1.3.5 2.4.5 1 .1 1.4.1 4.1.1s3.1 0 4.1-.1c1.1 0 1.8-.2 2.4-.5.7-.2 1.2-.6 1.8-1.1.5-.6.9-1.1 1.1-1.8.3-.6.5-1.3.5-2.4.1-1 .1-1.4.1-4.1s0-3.1-.1-4.1c0-1.1-.2-1.8-.5-2.4a4.9 4.9 0 0 0-1.1-1.8 4.9 4.9 0 0 0-1.8-1.1c-.6-.3-1.3-.5-2.4-.5C15.1 2 14.7 2 12 2z"/></svg></a></div>
    </div>
    <div class="foot-meta">
      <span class="foot-links"><span class="fg"><a href="/play">Play</a><span class="dot" aria-hidden="true"> · </span><a href="/#modes">Game modes</a><span class="dot" aria-hidden="true"> · </span><a href="/hosts">Trivia hosts</a></span><span class="dot" aria-hidden="true"> · </span><span class="fg"><a href="/function-nights">Function nights</a><span class="dot" aria-hidden="true"> · </span><a href="/#faq">FAQs</a><span class="dot" aria-hidden="true"> · </span><a href="/help">Help</a><span class="dot" aria-hidden="true"> · </span><a href="/#contact">Contact</a></span><span class="dot" aria-hidden="true"> · </span><span class="fg"><a href="/privacy">Privacy</a><span class="dot" aria-hidden="true"> · </span><a href="/terms">Terms</a></span></span><br>
      <a href="mailto:hello@venueplay.com.au">hello@venueplay.com.au</a><br>
      &copy; <span id="vp-year"></span> Gflam Group Pty Ltd, trading as venueplay
    </div>
  </div>
  <p class="wrap foot-country">venueplay and The Gflam Group of Companies acknowledge the Traditional Owners of the land on which we work and create. We pay our respects to Elders past and present.</p>
</footer>
<script>try{document.getElementById("vp-year").textContent=String(new Date().getFullYear());}catch(e){}</script>"""

# main's header (venueplay/help.html on origin/main, the Help link not marked current): inline wordmark, nav, Venue log in.
HEADER = """<header>
  <div class="wrap nav">
    <a class="logo" href="/" aria-label="venueplay home">
      <span class="word"><svg class="vp-wm" height="25.5" width="127.4" viewBox="-1 -729 4676 936" fill="none" aria-hidden="true" style="vertical-align:middle;filter:none;overflow:visible" data-vp-mark="wordmark"><path fill="currentColor" d="M198 -0L-1 -489L185 -489L312 -77L241 -77L367 -489L551 -489L352 -0L198 -0ZM821 11Q739 11 676 -22Q613 -54 577 -112Q541 -170 541 -245Q541 -319 576 -376Q611 -434 672 -468Q732 -501 808 -501Q882 -501 940 -470Q997 -438 1030 -382Q1062 -327 1062 -256Q1062 -241 1060 -226Q1059 -210 1054 -190L623 -188L623 -300L985 -303L907 -254Q906 -295 895 -322Q884 -348 863 -362Q842 -376 810 -376Q777 -376 753 -360Q729 -344 716 -315Q703 -286 703 -245Q703 -203 717 -174Q731 -144 757 -129Q783 -114 821 -114Q857 -114 884 -126Q912 -138 934 -163L1025 -72Q989 -31 938 -10Q886 11 821 11ZM1429 -0L1429 -276Q1429 -310 1409 -330Q1389 -349 1358 -349Q1337 -349 1320 -340Q1304 -331 1295 -315Q1286 -299 1286 -276L1218 -308Q1218 -367 1244 -410Q1270 -452 1316 -476Q1361 -499 1419 -499Q1472 -499 1514 -474Q1555 -450 1579 -409Q1603 -368 1603 -316L1603 -0L1429 -0ZM1112 -0L1112 -489L1286 -489L1286 -0L1112 -0ZM1903 11Q1834 11 1780 -16Q1727 -44 1696 -94Q1666 -143 1666 -206L1666 -489L1840 -489L1840 -206Q1840 -186 1848 -171Q1856 -156 1870 -148Q1884 -140 1903 -140Q1931 -140 1948 -158Q1966 -176 1966 -206L1966 -489L2140 -489L2140 -206Q2140 -142 2110 -93Q2080 -44 2026 -16Q1973 11 1903 11ZM2460 11Q2378 11 2315 -22Q2252 -54 2216 -112Q2180 -170 2180 -245Q2180 -319 2215 -376Q2250 -434 2310 -468Q2371 -501 2447 -501Q2521 -501 2578 -470Q2636 -438 2668 -382Q2701 -327 2701 -256Q2701 -241 2700 -226Q2698 -210 2693 -190L2262 -188L2262 -300L2624 -303L2546 -254Q2545 -295 2534 -322Q2523 -348 2502 -362Q2481 -376 2449 -376Q2416 -376 2392 -360Q2368 -344 2355 -315Q2342 -286 2342 -245Q2342 -203 2356 -174Q2370 -144 2396 -129Q2422 -114 2460 -114Q2496 -114 2524 -126Q2551 -138 2573 -163L2664 -72Q2628 -31 2576 -10Q2525 11 2460 11ZM3042 10Q2995 10 2955 -7Q2915 -24 2889 -54Q2863 -83 2857 -122L2857 -360Q2863 -399 2890 -430Q2916 -462 2956 -480Q2995 -499 3042 -499Q3113 -499 3167 -466Q3221 -434 3252 -376Q3282 -318 3282 -244Q3282 -171 3252 -114Q3221 -56 3167 -23Q3113 10 3042 10ZM2751 207L2751 -489L2925 -489L2925 -366L2896 -248L2921 -129L2921 207L2751 207ZM3009 -145Q3038 -145 3060 -158Q3082 -171 3094 -194Q3106 -216 3106 -245Q3106 -274 3094 -296Q3082 -318 3060 -331Q3038 -344 3010 -344Q2983 -344 2961 -332Q2939 -319 2927 -296Q2915 -274 2915 -245Q2915 -216 2927 -194Q2939 -171 2960 -158Q2982 -145 3009 -145ZM3338 -0L3338 -729L3512 -729L3512 -0L3338 -0ZM4331 1L4135 -489L4321 -489L4441 -86L4368 -86L4489 -489L4675 -489L4474 1L4331 1ZM4215 207L4360 -112L4474 1L4390 207L4215 207ZM3802 10Q3734 10 3681 -23Q3628 -56 3598 -114Q3568 -171 3568 -244Q3568 -318 3598 -376Q3628 -434 3681 -466Q3734 -499 3802 -499Q3848 -499 3886 -482Q3924 -466 3948 -436Q3973 -406 3978 -368L3978 -122Q3973 -83 3948 -54Q3924 -24 3886 -7Q3848 10 3802 10ZM3721 -113C3721 -107 3724 -102 3729 -99C3734 -96 3740 -96 3745 -99L3966 -231C3971 -234 3974 -239 3974 -245C3974 -251 3971 -256 3966 -259L3745 -391C3740 -394 3734 -394 3729 -391C3724 -388 3721 -383 3721 -377L3721 -113ZM3928 -0L3928 -131L3978 -140L3978 -360L3928 -369L3928 -489L4099 -489L4099 -0L3928 -0Z"/><path fill="#FF1F8E" d="M3720 -113C3720 -107 3724 -101 3729 -98C3734 -95 3741 -95 3746 -98L3966 -231C3971 -234 3975 -239 3975 -245C3975 -251 3971 -256 3966 -259L3746 -392C3741 -395 3734 -395 3729 -392C3724 -389 3720 -383 3720 -377L3720 -113Z"/></svg></span>
    </a>
    <nav class="nav-links">
      <a href="/play">Play</a>
      <a href="/#modes">Game modes</a>
      <a href="/#offer">Pricing</a>
      <a href="/#faq">FAQs</a>
      <a href="/help">Help</a>
      <a href="/#contact">Contact</a>
    </nav>
    <a class="btn btn-ghost" href="/app/index.html">Venue log in</a>
  </div>
</header>"""

e = lambda s: html.escape(s, quote=True)


def page(slug, title, desc, og_title, body, crumbs=None):
    url = SITE + '/' + slug
    ld = ''
    if crumbs:
        items = ','.join('{"@type":"ListItem","position":%d,"name":"%s","item":"%s"}' % (i + 1, n, u)
                         for i, (n, u) in enumerate(crumbs))
        ld = ('<script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList",'
              '"itemListElement":[%s]}</script>\n' % items)
    return f"""<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>{e(title)} | venueplay</title>
<meta name="description" content="{e(desc)}">
<meta property="og:title" content="{e(og_title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/logos/venueplay-share.png?v=20261104">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="venueplay">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="{SITE}/logos/venueplay-share.png?v=20261104">
<link rel="canonical" href="{url}">
<link rel="icon" href="/favicon.ico?v=f6" sizes="any">
<link rel="icon" href="/favicon.svg?v=f6" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png?v=f6" type="image/png" sizes="32x32">
<link rel="icon" href="/favicon-48.png?v=f6" type="image/png" sizes="48x48">
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=f6">
{FONTS}
<!-- GENERATED by tools/build-trivia-theme-pages.py (Jobs row 267). Edit the script, not this file. -->
{ld}<style>
{CSS}
</style>
<script src="/app/vp-analytics.js"></script>
<script src="/app/vp-pixel.js"></script>
<link rel="stylesheet" href="/app/vp-footer.css">
<link rel="stylesheet" href="/app/vp-skip.css">
</head>
<body>
<a class="vp-skip" href="#main">Skip to content</a>
{HEADER}
<main id="main">
{body}
</main>
{FOOTER}
</body>
</html>
"""


def signup(campaign):
    return '/?' + UTM + campaign + '#claim'


def card_order():
    # A19-S1 (28 Dec): Christmas trivia goes LAST in every card list and in the hub meta, so from
    # January to November a theme night does not open on Christmas. The page itself and its sitemap
    # entry stay (people search it from about October).
    return [t for t in THEMES if t['slug'] != 'christmas-trivia'] + [t for t in THEMES if t['slug'] == 'christmas-trivia']


def theme_page(t):
    rounds = '\n'.join(
        f'      <div class="card"><h3>{e(n)}</h3><p>{e(p)}</p><p class="term">Search for <b>{e(r[1])}</b></p></div>'
        for r in t['rounds'] for n, p in [(r[0], r[2])])
    music = f'\n    <p class="note">{e(t["music"])}</p>' if t['music'] else ''
    others = '\n'.join(f'      <a class="card" href="/{o["slug"]}"><h3>{e(o["name"])}</h3><p>{e(o["lede"].split(".")[0])}.</p></a>'
                       for o in card_order() if o['slug'] != t['slug'])
    first = t['rounds'][0][1]
    body = f"""
<section class="hero" id="top">
  <div class="wrap">
    <p class="label"><a href="/trivia-themes">Trivia themes</a></p>
    <h1>{e(t['h1'][0])} <span class="accent">{e(t['h1'][1])}</span></h1>
    <p class="lede">{e(t['lede'])}</p>
    <div class="hero-cta">
      <a class="btn btn-primary" href="{signup(t['slug'])}">Start your free month</a>
      <a class="btn btn-ghost" href="/see-a-night">See a night</a>
    </div>
  </div>
</section>

<hr class="neon">

<section class="sec" id="topics">
  <div class="wrap">
    <div class="sec-head">
      <h2 class="sec-title">Four topics to start with</h2>
      <p class="sec-sub">Type the word into Search a topic in your trivia builder and we add matching questions from our bank. Swap any you don't like. Questions play in a random order on the night.</p>
    </div>
    <div class="grid">
{rounds}
    </div>{music}
  </div>
</section>

<section class="sec" id="how">
  <div class="wrap">
    <div class="sec-head">
      <h2 class="sec-title">How to set it up</h2>
    </div>
    <ol class="steps">
      <li><b>Open trivia in venueplay</b> and start a new night.</li>
      <li><b>Tap Search a topic</b> and type <b>{e(first)}</b>. Do the same for each topic.</li>
      <li><b>Add your own.</b> {e(t['tip'])}</li>
      <li><b>Put it on the TV.</b> Teams scan the code and answer on their phones. The leaderboard updates itself.</li>
    </ol>
  </div>
</section>

<section class="sec" id="faq">
  <div class="wrap narrow">
    <div class="sec-head">
      <h2 class="sec-title">Questions</h2>
    </div>
    <details class="q"><summary>Do players need an app?</summary><div class="a">No app to download. Teams scan the code on the TV and play in their phone's browser.</div></details>
    <details class="q"><summary>Who marks the answers?</summary><div class="a">venueplay does. Teams answer on their phones and the scores go straight to the leaderboard on the TV. Regulars who won't use a phone can play on a paper answer sheet, and the host adds their score to the leaderboard.</div></details>
    <details class="q"><summary>Can I write my own questions?</summary><div class="a">Yes. Create your own in the trivia builder: type the question and four answers, and add a picture if you like. It is saved to your venue and plays there straight away.</div></details>
    <details class="q"><summary>Where do the questions come from?</summary><div class="a">A bank of over 37,000 fact-checked, Aussie-friendly questions across every category, and it grows every week.</div></details>
  </div>
</section>

<section class="sec" id="more">
  <div class="wrap">
    <div class="sec-head">
      <h2 class="sec-title">More themes</h2>
    </div>
    <div class="grid">
{others}
    </div>
  </div>
</section>

<section class="sec" id="close">
  <div class="wrap">
    <p class="closer">Pick a night, pick a theme, and let the TV do the work.</p>
    <div class="hero-cta center">
      <a class="btn btn-primary" href="{signup(t['slug'])}">Start your free month</a>
    </div>
  </div>
</section>
"""
    crumbs = [('Trivia themes', SITE + '/trivia-themes'), (t['name'], SITE + '/' + t['slug'])]
    return page(t['slug'], t['title'], t['desc'], ' '.join(t['h1']), body, crumbs)


def hub_page():
    cards = '\n'.join(f'      <a class="card" href="/{t["slug"]}"><h3>{e(t["name"])}</h3><p>{e(t["lede"].split(".")[0])}.</p></a>'
                      for t in card_order())
    body = f"""
<section class="hero" id="top">
  <div class="wrap">
    <p class="label">Trivia themes</p>
    <h1>Themed trivia nights, <span class="accent">ready in minutes.</span></h1>
    <p class="lede">A theme gives people a reason to book a table and something to post about. Pick one below, pull the questions from our bank, add some of your own and put it on the TV.</p>
    <div class="hero-cta">
      <a class="btn btn-primary" href="{signup('trivia-themes')}">Start your free month</a>
      <a class="btn btn-ghost" href="/see-a-night">See a night</a>
    </div>
  </div>
</section>

<hr class="neon">

<section class="sec" id="themes">
  <div class="wrap">
    <div class="sec-head">
      <h2 class="sec-title">Pick a theme</h2>
      <p class="sec-sub">Not here? Type any topic into Search a topic in the trivia builder and we find questions about it.</p>
    </div>
    <div class="grid three">
{cards}
    </div>
  </div>
</section>
"""
    return page('trivia-themes', 'Themed trivia nights for pubs and clubs',
                'Themed trivia night ideas for pubs and clubs: music, sport, 80s and 90s, Aussie and Christmas trivia, with questions you can line up in minutes on venueplay.',
                'Themed trivia nights, ready in minutes.', body, [('Trivia themes', SITE + '/trivia-themes')])


def count():
    """Recount every search word on the master bank: live (substring) and on theme (word start, no exclusions)."""
    qs = json.load(io.open(BANK, encoding='utf-8'))['questions']
    texts = [(q['question'] + ' | ' + (q.get('category') or ''), q) for q in qs]
    rng = random.Random(267)
    fails = []
    print('bank: %s (%d questions)' % (os.path.relpath(BANK, ROOT), len(qs)))
    for t in THEMES:
        for r in t['rounds']:
            term, excl = r[1].lower(), (r[3] if len(r) > 3 else ())
            live = [(s, q) for s, q in texts if term in s.lower()]
            start = re.compile(r'(?<![a-z])' + re.escape(term))
            bad = re.compile(r'(?<![a-z])(' + '|'.join(re.escape(x) for x in excl) + r')') if excl else None
            on = [(s, q) for s, q in live if start.search(s.lower()) and not (bad and bad.search(s.lower()))]
            share = len(on) / len(live) if live else 0
            ok = len(on) >= 30 and share >= 0.85
            if not ok:
                fails.append('%s: %s' % (t['slug'], term))
            print('%-4s %-18s %-15s live %5d  on theme %5d  (%d%%)' % ('ok' if ok else 'FAIL', t['slug'], term, len(live), len(on), round(share * 100)))
            for s, q in rng.sample(on, min(3, len(on))):
                print('       ' + q['question'][:100])
    if fails:
        print('FAILED: ' + ', '.join(fails)); sys.exit(1)
    print('every round has 30+ on-theme questions and 85%+ of live hits on theme')


def build():
    out = {'trivia-themes.html': hub_page()}
    for t in THEMES:
        out[t['slug'] + '.html'] = theme_page(t)
    for name, src in out.items():
        body = src[src.index('<body'):]
        text = re.sub(r'<[^>]+>', ' ', re.sub(r'<(script|style)[^>]*>.*?</\1>|<!--.*?-->', ' ', body, flags=re.S))
        head = ' '.join(re.findall(r'<(?:title|meta)[^>]*>[^<]*', src[:src.index('<body')]))
        if re.search(r'\bround', text + head, re.I):
            sys.exit('%s promises a round: the trivia builder has none (questions play in a random order)' % name)
    return out


if __name__ == '__main__':
    if '--count' in sys.argv:
        count(); sys.exit(0)
    pages = build()
    bad = []
    for name, src in pages.items():
        p = os.path.join(OUT, name)
        if '--check' in sys.argv:
            cur = io.open(p, encoding='utf-8').read() if os.path.isfile(p) else ''
            if cur != src:
                bad.append(name)
        else:
            io.open(p, 'w', encoding='utf-8').write(src)
    if bad:
        print('out of date: ' + ', '.join(bad)); sys.exit(1)
    print('%d pages %s' % (len(pages), 'match' if '--check' in sys.argv else 'written'))
