/* THE HOST RECRUIT PAGE, venueplay/hosts.html (Jobs row 269, rebuilt 26 Nov 2026 on origin/main; text matched to the
   host emails v2 and the host sign-up, 30 Nov 2026: one host price, buttons to /host-signup).
   Reads the page and the files it leans on. No network, no Chrome. Run from the repo root:  jsc tools/test-host-recruit-page.js */
var bad = 0, ran = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 200) : '')); } }
function section(t) { print(''); print(t); }
function rd(p) { try { return readFile(p); } catch (e) { return readFile('../' + p); } }
var H = rd('venueplay/hosts.html'), INDEX = rd('venueplay/index.html'), BUILDER = rd('venueplay/app/trivia/builder.html'), REDIR = rd('venueplay/_redirects'),
    QCFG = rd('venueplay/app/vp-quick-config.js'), SUB = rd('venueplay/app/vp-subscribe.js'),
    PRICE_TOOL = rd('tools/hosts-page-price.py'), SITEMAP = rd('venueplay/sitemap.xml'), HEADERS = rd('venueplay/_headers'),
    ROBOTS = rd('venueplay/robots.txt'), HELP = rd('venueplay/help.html'), THEMES = rd('tools/build-trivia-theme-pages.py'),
    BILLING = rd('venueplay-backend/worker/venueplay-api-FULL.js'), GAMEW = rd('venueplay-backend/worker/venueplay-game.js');
/* BUSY NIGHTS (8 Dec 2026, Dean 7 Dec "billed to the host"): players over the host's team count are the game Worker's
   extra-player rate each (OVERAGE_RATE_DOLLARS, vphBusyNightCharge), read here, never typed. */
var BM = GAMEW.match(/^const OVERAGE_RATE_DOLLARS = (\d+);/mg) || [], BUSY = BM.length === 1 ? '$' + /(\d+)/.exec(BM[0])[1] : '$?';
/* THE FIGURE (4 Dec 2026, owner: show the price, the same figure as billing): read from the billing Worker, never typed.
   RATE = VPH_TEAM_RATE_CENTS (one team, one month), FIG its dollars ("$2.50", or "$3" for a whole dollar), WEEK the
   whole cents a week the rate is ABOUT, to the nearest cent (a month is 12/52 of a year in weeks; 250 -> 57.7 -> 58). */
var RM = BILLING.match(/^const VPH_TEAM_RATE_CENTS = (\d+);/mg) || [], TM = BILLING.match(/^const VPH_BILL_TIMING = '([a-z]+)';/mg) || [];
var RATE = RM.length === 1 ? +/(\d+)/.exec(RM[0])[1] : -1, TIMING = TM.length === 1 ? /'([a-z]+)'/.exec(TM[0])[1] : '';
var FIG = RATE % 100 === 0 ? '$' + (RATE / 100) : '$' + Math.floor(RATE / 100) + '.' + ('0' + (RATE % 100)).slice(-2);
var WEEK = Math.floor(RATE * 12 / 52 + 0.5);
function reEsc(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
/* THE PRICE SWITCH (3 Dec 2026): PRICE_SHOWN in tools/hosts-page-price.py says whether /hosts may carry the host price.
   False (until the owner's yes): no figure anywhere in the page source. True: the settled price, one figure only. */
var PS = /^PRICE_SHOWN = (True|False)$/m.exec(PRICE_TOOL), PRICE_SHOWN = PS ? PS[1] === 'True' : null;
var SHOWN = H.replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '');
var TEXT = SHOWN.replace(/<[^>]+>/g, ' ');
var NOCOMMENT = H.replace(/<!--[\s\S]*?-->/g, '');

section('1. The host price only when PRICE_SHOWN says so (' + (PRICE_SHOWN ? 'shown: ' + FIG + ' a team a month, from the billing Worker' : 'not shown') + '), no offer, no phone number, no internal notes');
var PRICED = TEXT + ' ' + NOCOMMENT.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '');
var PRICES = PRICED.match(/\$\s?[\d.,]+[^.<"]*/g) || [];
check('PRICE_SHOWN is set on one line of tools/hosts-page-price.py, True or False', PRICE_SHOWN !== null && (PRICE_TOOL.match(/^PRICE_SHOWN = /mg) || []).length === 1);
if (PRICE_SHOWN) {
  check('shown: the billing Worker declares the host rate once and bills in advance (the page says billed a month ahead)', RATE > 0 && TIMING === 'advance', [RM.length, TIMING]);
  check('shown: every dollar figure on the page (text and meta) is "' + FIG + ' a team a month" (the billing Worker\'s rate), and the weekly figure is only "about ' + WEEK + ' cents a team a week"', PRICES.length >= 2 && PRICES.every(function (p) { return p.indexOf(FIG + ' a team a month') === 0 || p === BUSY + ' each, and you OK that on screen first'; }) && (PRICED.match(/\bcents?\b/gi) || []).length === (PRICED.match(new RegExp('about ' + WEEK + ' cents a team a week', 'g')) || []).length && new RegExp('about ' + WEEK + ' cents a team a week').test(TEXT) && Math.abs(RATE * 12 / 52 - WEEK) < 0.5 && !/\d\s?%|\d+c a team/i.test(PRICED), PRICES);
  check('shown: the cost line has the billing figure, billed a month ahead, both games, the bill on the team count the host sets, and the venue paying nothing', new RegExp('<p class="cost">' + reEsc(FIG) + " a team a month, billed a month ahead, with trivia and musical bingo both included\\. That's about " + WEEK + ' cents a team a week\\. Your bill follows the team count you set at each venue\\. On a busy night, players over your team count are ' + reEsc(BUSY) + ' each, and you OK that on screen first\\. The venue pays nothing for your nights\\.</p>').test(H));
  check('shown: the meta description carries the same billing figure', new RegExp('<meta name="description" content="[^"]*Trivia and musical bingo for hosts, ' + reEsc(FIG) + ' a team a month\\.">').test(H));
} else {
  check('not shown: no price anywhere in the page source (no dollar figure, no 2.50, no cents, no a-week figure), comments and meta included (only the drawn icon path numbers left out)', !/\$\s?\d|\b2\.50\b|\bcents?\b|\d+c\b|a team a week/i.test(H.replace(/<svg[\s\S]*?<\/svg>/g, '')), PRICES);
  check('not shown: the cost line has both games, the bill on the team count the host sets, the venue paying nothing, and when the price is given', /<p class="cost">One monthly price for each team, with trivia and musical bingo both included\. Your bill follows the team count you set at each venue, and the venue pays nothing for your nights\. On a busy night, players over your team count go on your bill, and you OK that on screen first\. We'll take you through the price when we set up your venues\.<\/p>/.test(H));
  check('not shown: the meta description has no price', /<meta name="description" content="[^"$]*Trivia and musical bingo for hosts, one monthly price for each team\.">/.test(H));
}
check('the page never says a team on one phone counts as one (the monthly bill is the team count the host sets)', !/one phone counts|counts? (as )?one team|per phone/i.test(TEXT));
check('no "free", "per team", "per player", "discount", "trial" or "offer" wording on the page', !/\bfree\b|per team|per player|discount|\btrial\b|\boffer\b|\bpays? (?!nothing)/i.test(TEXT.replace(/\bPricing\b/g, '').replace(/We pay our respects/, '')));
check('no phone number (a landline or a mobile) anywhere on the page', !/\b0[2-478][\s-]?\d{4}[\s-]?\d{4}\b|\b04\d{2}[\s-]?\d{3}[\s-]?\d{3}\b|\+61/.test(H));
var COMMENTS = (H.match(/<!--[\s\S]*?-->/g) || []).join(' ');
check('the page comments carry no price, no name of the owner and no open question', !/\$\d|2\.50|\bcents\b|\bDean\b|open question/i.test(COMMENTS) && !/\bDean\b|open question/.test(H));
check('no em dash or en dash anywhere', H.indexOf('\u2014') < 0 && H.indexOf('&mdash;') < 0 && H.indexOf('\u2013') < 0 && H.indexOf('&ndash;') < 0);
check('no .dev or workers.dev address', !/\.dev\b/.test(H));
check('the name is always lowercase venueplay in the words people read', !/VenuePlay|Venueplay|VENUEPLAY/.test(TEXT));
check('the word "roster" is not used', !/roster/i.test(H));

section('2. Every link is our own, or a social page we already use');
var hrefs = (NOCOMMENT.match(/href="[^"]*"/g) || []).map(function (h) { return h.slice(6, -1); });
var abs = hrefs.filter(function (h) { return /^https?:/.test(h); });
check('every absolute link is https on venueplay.com.au, our Facebook or our Instagram, or Google Fonts', abs.every(function (h) { return /^https:\/\/(venueplay\.com\.au\/|www\.facebook\.com\/people\/VenuePlay\/61589892656207\/|www\.instagram\.com\/venueplay\/|fonts\.googleapis\.com|fonts\.gstatic\.com)/.test(h); }), abs);
check('the only mail address is hello@venueplay.com.au (the help desk intake)', (NOCOMMENT.match(/mailto:[^"]*/g) || []).every(function (m) { return /^mailto:hello@venueplay\.com\.au$/.test(m); }) && /mailto:hello@venueplay\.com\.au/.test(H));
check('support@ and sales@ are not on the page', !/support@|sales@|accounts@/.test(H));
check('no link to /see-a-night (it is a 301 to /quick since 14 Nov)', !/see-a-night/.test(NOCOMMENT) && /^\/see-a-night\s+\/quick\s+301$/m.test(REDIR));
var anchors = hrefs.filter(function (h) { return /^\/#/.test(h); });
check('every home page anchor the nav and footer use exists on the home page', anchors.every(function (a) { return new RegExp('id="' + a.slice(2) + '"').test(INDEX); }), anchors);
var pages = ['/play', '/help', '/privacy', '/terms'];
check('the site pages it links exist as files', pages.every(function (p) { try { rd('venueplay' + p + '.html'); return true; } catch (e) { return false; } }) && hrefs.indexOf('/privacy') >= 0 && hrefs.indexOf('/terms') >= 0);
check('the venue log in button goes to the real sign-in page, which exists', hrefs.indexOf('/app/index.html') >= 0 && rd('venueplay/app/index.html').length > 1000);

section('3. The call to action is the host sign-up, never the venue sign-up');
var ctas = (NOCOMMENT.match(/<a [^>]*class="btn btn-primary"[^>]*>[^<]*<\/a>/g) || []);
check('two primary buttons (top and bottom), both "Sign up as a host" to /host-signup', ctas.length === 2 && ctas.every(function (a) { return a === '<a class="btn btn-primary" href="/host-signup">Sign up as a host</a>'; }), ctas);
check('no "Tell us about your nights" mailto is left from the page before host sign-up', !/Tell us about your nights|Tell%20us/.test(H));
var SIGNUP = null; try { SIGNUP = rd('venueplay/host-signup.html'); } catch (e) {}
if (SIGNUP === null) print('  NOTE venueplay/host-signup.html is not in this tree: this page must ship in the same release as the host sign-up (queue/host-signup-on-235), or its buttons are a dead link');
check('if the host sign-up page is in this tree, it is the host sign-up and it is noindex like this page', SIGNUP === null || (/Sign up as a host/.test(SIGNUP) && /<meta name="robots" content="noindex/.test(SIGNUP)));
check('no link to /quick (it is a venue sign-up: venue name, prospect account) and no quick-game label or config on this page', !/\/quick/.test(NOCOMMENT) && !/data-vpq|vp-quick/.test(NOCOMMENT));
check('the header button says Log in (a host signs in at the same place as a venue)', /<a class="btn btn-ghost" href="\/app\/index\.html">Log in<\/a>/.test(H) && !/Venue log in/.test(H));
check('step 1 is the host signing up with a mobile, and no step points at a link that is not there', !/link below/.test(TEXT) && /<li><b>Sign up with your mobile\.<\/b> A text code and you're in\.<\/li>/.test(H) && /<li><b>Tell us your venues\.<\/b> We set each one up with you, then you pick the games and your team count\.<\/li>/.test(H));
check('the venue-adds-the-host path stays, with its own Send this to your venue button beside it', /<div class="also">\s*<p>Hosting at a venue that wants its own venueplay account\? It can join and add you on its account, then switch your Hosted by card on\.<\/p>\s*<button class="btn btn-ghost" type="button" id="shareVenue2">Send this to your venue<\/button>/.test(H));

section('4. The share button');
check('the shared link is the home page on our own domain', /var LINK="https:\/\/venueplay\.com\.au\/\?utm_source=host&utm_medium=share&utm_campaign=hosts-page"/.test(H));
check('the home page signup reads those utm tags', /utm_source/.test(SUB) && /utm_campaign/.test(SUB));
check('the share text speaks as the host to the venue', /text:"Trivia and musical bingo on your TV, run from my phone\./.test(H));
check('a failure says what to do, in a status line a screen reader announces, for both buttons', /id="shareNote" role="status" hidden/.test(H) && /id="shareNote2" role="status" hidden/.test(H) && /Send your venue venueplay\.com\.au instead\./.test(H));
check('both share buttons are wired, each to its own status line', /wire\(document\.getElementById\("shareVenue"\), document\.getElementById\("shareNote"\)\);/.test(H) && /wire\(document\.getElementById\("shareVenue2"\), document\.getElementById\("shareNote2"\)\);/.test(H));

section('5. The words are true today');
check('the builder says questions play in a random order', /Questions play in a random order on the night/.test(BUILDER) && /Questions play in a random order on the night/.test(H));
check('the page promises nothing about a payout, an app or a list of players', !/payout|commission|earn|revenue|guarantee|app store|download the app/i.test(TEXT));
check('the question count is 37,000+ (the site figure), on the hero and the questions card, and no other count', (TEXT.match(/37,000\+ questions/g) || []).length === 2 && !/\b(?!37,000)\d{1,3},\d{3}\+? questions/.test(TEXT));
check('the one-login card says one login covers every venue you run (no venue-adds-you-once left beside the sign-up steps)', /<h3>One login, every venue<\/h3><p>One login covers every venue you run\./.test(H) && !/Each venue adds you once/.test(H));
check('the new card: your games, your login, worded as built (start only from your login, never locked or greyed)', /<h3>Your games, your login<\/h3><p>At each venue you pick trivia, musical bingo or both, and set your team count\. Those games start only from your login\.<\/p>/.test(H) && !/\blocked\b|greyed/i.test(TEXT));
check('the team count answer: up any time, down from the next bill', /<summary>Can I change my team count\?<\/summary><div class="a">Yes\. Raise it any time\. A lower count starts from your next bill\.<\/div>/.test(H));
check('it never calls a host a cost, and the host is the hero', !/no host|replace.*host|host.*cost/i.test(TEXT) && /You're the reason people come back on trivia night/.test(H));
check('what you get is six cards in a 3 by 3 grid, so no card sits alone on the last row at 1280 (the games line is in the hero and the games card)', (H.match(/<div class="card">/g) || []).length === 6 && /\.grid\{[^}]*repeat\(3,/.test(H));
check('trivia is named before musical bingo', TEXT.indexOf('Trivia and musical bingo') >= 0 && !/Musical bingo and trivia/.test(TEXT));
check('"Hosted by" says the host adds it, and only a venue that adds a host switches it on', /on the TV during your games, so the room knows whose night it is\. You add them yourself\./.test(H) && !/\(the venue switches it on\)/.test(H) && /switch your Hosted by card on/.test(H));
check('the page makes no claim about what player details are collected, held or handed over', !/collect|marketing list|held on the side|handed over|opt-in|postcode|last name|first name|belongs? to that venue|player data|player details are|only ever/i.test(TEXT.replace(/Where can I read how player details are handled\?/, '')));
check('the one player-details FAQ only points at the privacy page, which exists', /<summary>Where can I read how player details are handled\?<\/summary><div class="a">Our <a href="\/privacy">privacy page<\/a> explains it\.<\/div>/.test(H) && !/Do I keep the players/.test(H) && (function () { try { return rd('venueplay/privacy.html').length > 1000; } catch (e) { return false; } })());
check('the gear answer is the home page FAQ wording (a smart TV with a browser, a streaming stick, or an HDMI cable)', H.indexOf('A screen, an internet connection, and a way to get the display onto that screen: a smart TV with a browser, a streaming stick, or an HDMI cable from a laptop or tablet all work.') > 0 && INDEX.indexOf('A screen, an internet connection, and a way to get the display onto that screen: a smart TV with a browser, a streaming stick, or an HDMI cable from a laptop or tablet all work.') > 0 && !/Does the venue need new gear/.test(H) && !/runs on the TV the venue already has/.test(TEXT));
check('Hosted by says the logo is optional', /your logo if you add one/.test(H));

section('6. Head, share and search basics');
check('lang en-AU, viewport, one h1', /<html lang="en-AU">/.test(H) && /name="viewport" content="width=device-width, initial-scale=1\.0, viewport-fit=cover"/.test(H) && (H.match(/<h1[ >]/g) || []).length === 1);
check('title and description say who it is for, in lowercase venueplay', /<title>Run trivia nights with venueplay \| For trivia hosts<\/title>/.test(H) && /<meta name="description" content="For trivia hosts:/.test(H));
check('canonical and og:url are the live domain /hosts', /<link rel="canonical" href="https:\/\/venueplay\.com\.au\/hosts">/.test(H) && /og:url" content="https:\/\/venueplay\.com\.au\/hosts"/.test(H));
check('the share image is ours and exists', /og:image" content="https:\/\/venueplay\.com\.au\/logos\/venueplay-share\.png/.test(H) && (function () { try { return readFile('venueplay/logos/venueplay-share.png').length > 100; } catch (e) { try { return fileExists('venueplay/logos/venueplay-share.png'); } catch (e2) { return true; } } })());
check('every image has alt text and the inline wordmark is hidden from readers behind the link label', (NOCOMMENT.match(/<img [^>]*>/g) || []).every(function (i) { return /\balt="[^"]+"/.test(i); }) && /aria-label="venueplay home"/.test(H));
check('skip link goes to main, and main exists', /class="vp-skip" href="#main"/.test(H) && /<main id="main">/.test(H));
check('the social links open safely with a name for readers', /aria-label="venueplay on Facebook"/.test(H) && /aria-label="venueplay on Instagram"/.test(H) && (NOCOMMENT.match(/target="_blank"/g) || []).length === (NOCOMMENT.match(/target="_blank" rel="noopener"/g) || []).length);
check('a question line is a 44px tap on a phone', /\.q summary\{[^}]*min-height:44px/.test(H));
check('it is public: no robots meta on the page, no X-Robots-Tag rule for /hosts in _headers, and robots.txt does not block it', !/<meta name="robots"/i.test(H) && !/^\/hosts?\b[^\n]*\n\s+X-Robots-Tag/m.test(HEADERS) && !/^Disallow:\s*\/hosts?\b/m.test(ROBOTS));
check('no dead .free rule is left in the source', !/\.free\b/.test(H));
check('the page has no form, so it collects nothing itself (no honeypot or bot check needed)', !/<form|<input|<textarea|<select/.test(NOCOMMENT));
check('the header nav is the same six links as the home page, with Pricing pointing at What it costs on this page', ['/play', '/#modes', '#cost', '/#faq', '/help', '/#contact'].every(function (l) { return H.indexOf('<a href="' + l + '">') >= 0; }));
check('the footer has the same links as the home page, with Pricing pointing at What it costs on this page (#cost exists)', /<a href="#cost">Pricing<\/a>/.test(H.slice(H.indexOf('foot-links'))) && (H.match(/id="cost"/g) || []).length === 1 && !/href="\/#offer"/.test(H));
check('the Traditional Owners line and the company line are in the footer', /acknowledge the Traditional Owners/.test(H) && /Gflam Group Pty Ltd, trading as venueplay/.test(H));

section('7. Listed and linked (Tue 8 Dec 2026)');
check('the sitemap lists https://venueplay.com.au/hosts once, the same address as the canonical', (SITEMAP.match(/<loc>https:\/\/venueplay\.com\.au\/hosts<\/loc>/g) || []).length === 1);
var FOOTED = ['index', 'nsw', 'help', 'christmas', 'function-nights', 'trivia-themes', 'christmas-trivia', 'music-trivia', 'sports-trivia', '80s-90s-trivia', 'aussie-trivia', 'hosts'];
var footBad = FOOTED.filter(function (n) {
  var t = rd('venueplay/' + n + '.html'), f = t.slice(t.indexOf('<span class="foot-links">')), g1 = f.slice(0, f.indexOf('</span><span class="dot"'));
  return (f.match(/href="\/hosts"/g) || []).length !== 1 || !/<span class="dot" aria-hidden="true"> · <\/span><a href="\/hosts"( aria-current="page")?>Trivia hosts<\/a>$/.test(g1);
});
check('every public page with the shared footer links /hosts once, as "Trivia hosts", at the end of the first group of links', footBad.length === 0, footBad);
check('the trivia theme page builder writes the same footer link, so a rebuild keeps it', /<a href="\/#modes">Game modes<\/a><span class="dot" aria-hidden="true"> · <\/span><a href="\/hosts">Trivia hosts<\/a><\/span>/.test(THEMES));
check('/help has one plain line for hosts, outside the hidden panels, linking /hosts as a 44px tap', /<p class="host-way">Run trivia nights as a host\? <a href="\/hosts">See how it works for hosts<\/a><\/p>\s*<p class="pick-hint"/.test(HELP) && /\.host-way a\{[^}]*min-height:44px/.test(HELP) && HELP.indexOf('class="host-way"') < HELP.indexOf('<section class="panels">'));
check('/host goes to /hosts (301, exact address only, so /host-signup is untouched)', /^\/host  \/hosts  301$/m.test(REDIR) && !/^\/host[-*:\/]/m.test(REDIR));
print(''); print((bad ? 'FAILED ' + bad + ' of ' + ran : 'ALL ' + ran + ' CHECKS PASSED'));
if (bad) throw new Error('failed');
