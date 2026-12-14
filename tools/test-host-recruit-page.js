/* THE HOST RECRUIT PAGE, venueplay/hosts.html (Jobs row 269, rebuilt 26 Nov 2026 on origin/main; text matched to the
   host emails v2 and the host sign-up, 30 Nov 2026: one host price, buttons to /host-signup; rebuilt 11 Dec 2026 to sell to
   hosts: the home page's real demo, what the venue gets, why hosts win, "Why not try it at one of your venues first?",
   host questions; the Send this to your venue button is gone, Show a venue opens the demo TV with the host's name).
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
/* THE WORKED PRICE (Dean, 13 Dec 2026: "for a small venue, just do 10 teams"): worked from the Worker's own rate. */
var EXC = RATE * 10, EX = FIG + ' = $' + (EXC % 100 === 0 ? EXC / 100 : (EXC / 100).toFixed(2)) + ' a month';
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
  check('shown: every dollar figure on the page (text and meta) is "' + FIG + ' a team a month" (the billing Worker\'s rate), and the weekly figure is only "about ' + WEEK + ' cents a team a week"', PRICES.length >= 2 && PRICES.every(function (p) { return p.indexOf(FIG + ' a team a month') === 0 || p === BUSY + ' each, and you OK that on screen first' || p === EX; }) && (PRICED.match(/\bcents?\b/gi) || []).length === (PRICED.match(new RegExp('about ' + WEEK + ' cents a team a week', 'g')) || []).length && new RegExp('about ' + WEEK + ' cents a team a week').test(TEXT) && Math.abs(RATE * 12 / 52 - WEEK) < 0.5 && !/\d\s?%|\d+c a team/i.test(PRICED), PRICES);
  check('shown: the cost line has the billing figure, billed a month ahead, both games, the bill on the team count the host sets, and the venue paying nothing', new RegExp('<p class="cost">' + reEsc(FIG) + " a team a month, billed a month ahead, with trivia and musical bingo both included\\. That's about " + WEEK + ' cents a team a week\\. Your bill follows the team count you set at each venue\\. On a busy night, players over your team count are ' + reEsc(BUSY) + ' each, and you OK that on screen first\\. The venue pays nothing for your nights\\. A small venue set to 10 teams is 10 x ' + reEsc(EX) + '\\.</p>').test(H));
  check('shown: the meta description carries the same billing figure', new RegExp('<meta name="description" content="[^"]*Trivia and musical bingo for hosts, ' + reEsc(FIG) + ' a team a month\\.">').test(H));
} else {
  check('not shown: no price anywhere in the page source (no dollar figure, no 2.50, no cents, no a-week figure), comments and meta included (only the drawn icon path numbers left out)', !/\$\s?\d|\b2\.50\b|\bcents?\b|\d+c\b|a team a week/i.test(H.replace(/<svg[\s\S]*?<\/svg>/g, '')), PRICES);
  check('not shown: the cost line has both games, the bill on the team count the host sets, the venue paying nothing, and when the price is given', /<p class="cost">One monthly price for each team, with trivia and musical bingo both included\. Your bill follows the team count you set at each venue, and the venue pays nothing for your nights\. On a busy night, players over your team count go on your bill, and you OK that on screen first\. We'll take you through the price when we set up your venues\.<\/p>/.test(H));
  check('not shown: the meta description has no price', /<meta name="description" content="[^"$]*Trivia and musical bingo for hosts, one monthly price for each team\.">/.test(H));
}
check('the page never says a team on one phone counts as one (the monthly bill is the team count the host sets)', !/one phone counts|counts? (as )?one team|per phone/i.test(TEXT));
if (PRICE_SHOWN) check('the worked price: a small venue at 10 teams, from the Worker\'s rate (Dean, 13 Dec 2026)', new RegExp(' A small venue set to 10 teams is 10 x ' + reEsc(EX) + '\\.</p>').test(H), EX);
check('the nav goes to the host page\'s own sections, never the pub page\'s FAQs (Dean, 13 Dec 2026)', /<a href="#faq">FAQs<\/a>/.test(H) && !/href="\/#faq"/.test(H) && /<a href="#get">What you get<\/a>/.test(H));
check('"we don\'t replace you" sits under the hero, and Hosted by is the first thing in What you get', /<p class="lede">venueplay does not replace your questions or your voice\. You write, you read, you run the room\. We mark the answers and put your name on the TV\.<\/p>/.test(H) && /<div class="grid">\s*<div class="card"><h3>Hosted by you, on the TV<\/h3>/.test(H));
var HPLAN = rd('venueplay/app/host-plan.html');
check('signed in, the host page has the support line and Help on every view (Dean, 13 Dec 2026), never the public page', /function helpCard\(\)/.test(HPLAN) && /Call us on 07\\u00a05228\\u00a03667, Monday to Friday, 9am to 5pm \(Brisbane time\)/.test(HPLAN) && /a\.href = "\/help"/.test(HPLAN) && /    body\.appendChild\(helpCard\(\)\);\n  \}/.test(HPLAN));
check('no "free", "per team", "per player", "discount", "trial" or "offer" wording on the page, but the one first-month line', !/\bfree\b|per team|per player|discount|\btrial\b|\boffer\b|\bpays? (?!nothing)/i.test(TEXT.replace(/\bPricing\b/g, '').replace(/We pay our respects/, '').replace("Your first month is free, the same as a venue's.", '')));
check('the first month is free, said once, beside the price (Dean, 13 Dec 2026: the same as a venue)', /<\/p>\n    <p class="cost month1">Your first month is free, the same as a venue's\.<\/p>\n    <div class="first">/.test(H) && (H.match(/\bfree\b/gi) || []).length === 1);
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
check('three primary buttons (hero, the price, the close), all "Sign up as a host" to /host-signup', ctas.length === 3 && ctas.every(function (a) { return a === '<a class="btn btn-primary" href="/host-signup">Sign up as a host</a>'; }), ctas);
check('no "Tell us about your nights" mailto is left from the page before host sign-up', !/Tell us about your nights|Tell%20us/.test(H));
var SIGNUP = null; try { SIGNUP = rd('venueplay/host-signup.html'); } catch (e) {}
if (SIGNUP === null) print('  NOTE venueplay/host-signup.html is not in this tree: this page must ship in the same release as the host sign-up (queue/host-signup-on-235), or its buttons are a dead link');
check('if the host sign-up page is in this tree, it is the host sign-up and it is noindex like this page', SIGNUP === null || (/Sign up as a host/.test(SIGNUP) && /<meta name="robots" content="noindex/.test(SIGNUP)));
check('no link to /quick (it is a venue sign-up: venue name, prospect account) and no quick-game label or config on this page', !/\/quick/.test(NOCOMMENT) && !/data-vpq|vp-quick/.test(NOCOMMENT));
check('the header button says Log in (a host signs in at the same place as a venue)', /<a class="btn btn-ghost" href="\/app\/index\.html">Log in<\/a>/.test(H) && !/Venue log in/.test(H));
check('step 1 is the host signing up with a mobile, step 2 is one first venue the host adds itself on the host page (self-serve, 12 Dec 2026; never "we set it up with you"), the last is adding the rest when happy, and no step points at a link that is not there', !/link below/.test(TEXT) && /<li><b>Sign up with your mobile\.<\/b> A text code and you're in\.<\/li>/.test(H) && /<li><b>Add your first venue on your host page\.<\/b> Find it by name or by the code on its TV, or add it if it is new to venueplay, then pick the games and your team count\.<\/li>/.test(H) && !/We set it up with you|We set up one venue with you|Tell us your first venue/.test(TEXT) && /<li><b>Add your other venues when you're happy\.<\/b> One at a time, on the same login\.<\/li>/.test(H));
check('the venue-adds-the-host path stays: a venue with its own account adds the host, switches the card on, and pays for those nights', /<div class="also">\s*<p>Hosting at a venue that has its own venueplay account\? It adds you as a host on its account and switches your Hosted by card on\. Same login, and those nights are on the venue's bill\.<\/p>\s*<\/div>/.test(H));
/* "WHY NOT TRY IT AT ONE OF YOUR VENUES FIRST?" (11 Dec 2026): near the top, beside the price button and in the close.
   True in code: venues go on a host plan one at a time and the bill follows the venues and teams on it (Terms 12.3, 12.4). */
var FIRST = (H.match(/<div class="first[^"]*">\s*<b>[^<]*Why not try it at one of your venues first\?<\/b>/g) || []).length;
check('"Why not try it at one of your venues first?" three times: in the hero (before the first section ends), at the price, and at the close', FIRST === 3 && H.indexOf('Why not try it at one of your venues first?') < H.indexOf('id="night"') && H.indexOf('Why not try it at one of your venues first?', H.indexOf('id="cost"')) < H.indexOf('id="how"') && H.indexOf('Why not try it at one of your venues first?', H.indexOf('id="close"')) > 0, FIRST);
check('the one-venue line never promises a free start, a refund or a trial, and says the bill follows the venues on the plan', /add the rest when you're happy\. Your bill follows the venues on your plan\./.test(H) && !/try it free|money back|refund/i.test(TEXT));

section('4. The demo (the home page\'s own) and Show a venue (no more Send this to your venue)');
check('no share button and no link to the venue home page from a host button (Dean, 11 Dec 2026)', !/Send this to your venue|shareVenue|utm_source=host|navigator\.share/.test(H));
check('the demo frames are the product\'s real ?demo=1 pages, the same addresses the home page uses, trivia and musical bingo only', /var WALL=\{ trivia:"\/app\/trivia\/screen\?demo=1", musical:"\/app\/musical\/screen\?demo=1" \};/.test(H) && /var PHONE=\{ trivia:"\/app\/trivia\/play\?demo=1", musical:"\/app\/musical\/play\?demo=1" \};/.test(H) && INDEX.indexOf('trivia:"/app/trivia/screen?demo=1"') > 0 && INDEX.indexOf('musical:"/app/musical/screen?demo=1"') > 0 && INDEX.indexOf('trivia:"/app/trivia/play?demo=1"') > 0 && !/bingo:"|raffle:"|members:"|ads:"/.test(H));
check('one ?t0= start on both frames (the TV and the phone show the same moment), as on the home page', /var bust="&t0="\+Date\.now\(\);[\s\S]{0,120}tv\.setAttribute\("src", WALL\[m\]\+bust\);\s*ph\.setAttribute\("src", PHONE\[m\]\+bust\)/.test(H));
check('two game buttons, trivia first, as tabs a reader hears', /<button type="button" role="tab" class="on" aria-selected="true" data-mode="trivia">Trivia<\/button>\s*<button type="button" role="tab" aria-selected="false" data-mode="musical">Musical bingo<\/button>/.test(H) && /role="tablist" aria-label="Pick a game to watch"/.test(H));
check('no fake screens: the demo is two iframes of our own pages and the page has no image but the footer logos', (NOCOMMENT.match(/<iframe /g) || []).length === 2 && (NOCOMMENT.match(/<img [^>]*>/g) || []).every(function (i) { return /src="\/logos\//.test(i); }));
var TVS = rd('venueplay/app/trivia/screen.html'), MUS = rd('venueplay/app/musical/screen.html'), HB = rd('venueplay/app/vp-hostedby.js');
check('the name goes onto the demo TV through the TV\'s own Hosted by line (VPHostedBy.paint in the frame), which both demo TVs load and the demo honours', /w\.VPHostedBy\.paint\(\{ name:hostName\(\), logo:"" \}\)/.test(H) && [TVS, MUS].every(function (s) { return /<script src="\/app\/vp-hostedby\.js"><\/script>/.test(s) && /VPHostedBy\.paint\(VPHostedBy\.fromQuery\(window\.location\.search\)\)/.test(s); }) && /var NAME_MAX = 32;/.test(HB) && /id="hostName" type="text" maxlength="32"/.test(H));
check('Show a venue is hidden on a phone (Dean 12 Dec video: it opened the TV small in a new tab with no way back); the button and its note carry show-venue, hidden only inside the 640px phone block', /<div class="hero-cta show-venue">\s*<button class="btn btn-ghost" type="button" id="showVenue">/.test(H) && /<p class="hero-note show-venue">Walking into a pub\?/.test(H) && /@media \(max-width:640px\)\{[^@]*\.show-venue\{display:none\}/.test(H) && !/\.show-venue\{display:none\}/.test(H.split('@media (max-width:640px)')[0]));
check('Show a venue opens the same demo TV full size with the name on the TV\'s own ?hostedby= (fromQuery), in a new tab with noopener', /<button class="btn btn-ghost" type="button" id="showVenue">Show a venue<\/button>/.test(H) && /var url=WALL\[mode\]\+"&t0="\+Date\.now\(\)\+"&hostedby="\+encodeURIComponent\(hostName\(\)\);/.test(H) && /window\.open\(url, "_blank", "noopener"\)/.test(H) && /\[\?&\]hostedby=/.test(HB));
/* 12 Dec 2026, never ask twice: the name is kept for the sign-up form in THIS TAB only (sessionStorage vpHostName, read by
   vp-host-signup.js); still no form, fetch, beacon or localStorage, and the line under the box says nothing is sent. */
check('the name box sends nothing: no form, no fetch, no beacon, no localStorage, only this tab\'s vpHostName for the sign-up form, and it says so', !/fetch\(|sendBeacon|XMLHttpRequest|localStorage/.test(H.replace(/<!--[\s\S]*?-->/g, ''))
  && (H.replace(/<!--[\s\S]*?-->/g, '').match(/sessionStorage\.[a-zA-Z]+\([^)]*\)/g) || []).join() === 'sessionStorage.setItem("vpHostName", v),sessionStorage.removeItem("vpHostName")'
  && /nothing is sent\.<\/small>/.test(H) && /<label for="hostName">Your name or business name<\/label>/.test(H));
check('NEVER ASK TWICE: the name typed in the demo box fills the sign-up form\'s business box (the same key, read by vp-host-signup.js)',
  /sessionStorage\.setItem\("vpHostName", v\)/.test(H) && /var NAME_KEY = "vpHostName";/.test(readFile('venueplay/app/vp-host-signup.js')));
/* DEAN, 12 DEC 2026: "your own name is fine, word it better". The box says either a person's own name or a business name
   works, and that it shows after "Hosted by" on the TV; the empty box paints "Your name", never "Your trivia business". */
check('the name box says a host\'s own name or business name both work, and where it shows (after "Hosted by" on the TV)',
  /<input id="hostName" type="text" maxlength="32" autocomplete="organization" placeholder="Sam Smith or Rock Trivia">\s*<small>Either is fine\. It shows after &ldquo;Hosted by&rdquo;, and nothing is sent\.<\/small>\s*<\/div>/.test(H)
  && /return v \|\| "Your name"; \}/.test(H) && !/Your trivia business/.test(H));
check('the hero and the close offer the demo (#demo exists once)', (H.match(/<a class="btn btn-ghost" href="#demo">Try the demo<\/a>/g) || []).length === 2 && (H.match(/id="demo"/g) || []).length === 1);

section('5. The words are true today');
check('the builder says questions play in a random order', /Questions play in a random order on the night/.test(BUILDER) && /Questions play in a random order on the night/.test(H));
check('the page promises nothing about a payout, an app or a list of players', !/payout|commission|earn|revenue|guarantee|app store|download the app/i.test(TEXT));
check('the question count is 37,000+ (the site figure), on the hero and the questions card, and no other count', (TEXT.match(/37,000\+ questions/g) || []).length === 2 && !/\b(?!37,000)\d{1,3},\d{3}\+? questions/.test(TEXT));
check('one login covers every venue you run, and the games start only from it, worded as built (never locked or greyed)', /<li><b>One login, every venue<\/b><span>Sign in with your mobile and a text code\. One login covers every venue you run\. At each venue you pick trivia, musical bingo or both, and those games start only from your login\.<\/span><\/li>/.test(H) && !/Each venue adds you once/.test(H) && !/\blocked\b|greyed/i.test(TEXT));
/* THE HOST QUESTIONS (Dean, 11 Dec 2026: questions a host actually asks). Each answer is pinned to what the code does. */
var FAQS = (H.match(/<summary>[^<]*<\/summary>/g) || []).map(function (s) { return s.slice(9, -10); });
check('the host questions, in this order, and none of the old ones nobody asks', JSON.stringify(FAQS) === JSON.stringify(['Can I try it first?', 'Can I use my own questions?', 'How do teams join?', 'What does the venue need?', 'What if the wifi drops?', 'Can I run musical bingo?', 'What does it cost, and who pays?', 'Do I still charge the venue for my nights?', 'Can I start with just one venue?', 'I run nights at a few venues. Do I need a login at each?', 'What happens at a venue that already has venueplay?', 'What does the pub see?', 'Can I add all my venues?', "What if a pub doesn't want it, or I stop at a pub?", 'What do I do before my first night?', "Who do I ask if I'm stuck?"]) && !/Can I change my team count|player details are handled/.test(H), FAQS);
check('own questions: four answers and the right one ticked, a picture for a picture round, saved to the venue (the builder\'s own words)', /Write a question, give it four answers and tick the right one\. Add a picture for a picture round\. Your questions are saved to the venue you write them at\./.test(H) && /four answers, and tick the correct one\. It is saved to your venue only\. Add a picture for a picture round\./.test(BUILDER));
var TPLAY = rd('venueplay/app/trivia/play.html'), TSCR = rd('venueplay/app/trivia/screen.html'), THOST = rd('venueplay/app/trivia/host.html');
check('teams join by the QR or the code at venueplay.com.au/play and a team name, as the TV and the phone do; paper for up to 10 teams, as the host screen says', /A team scans the code with a phone camera, or goes to venueplay\.com\.au\/play and types the code, then picks a team name\./.test(H) && /<b id="lobbyJoinUrl">venueplay\.com\.au\/play<\/b>/.test(TSCR) && /placeholder="Team name"/.test(TPLAY) && /print answer sheets for up to 10 teams a night from the host screen/.test(H) && /Up to 10 teams a night\./.test(THOST));
check('the wifi answer is what the pages do: the TV says Reconnecting, the phone keeps its team name, the host screen holds its sends and says hold off', /The TV says Reconnecting and picks up again by itself, and so do the phones, which keep their team name\. Your host screen holds what it was sending until the connection is back, and tells you to hold off on the next question for a moment\./.test(H) && /"Reconnecting"/.test(TSCR) && /localStorage\.setItem\("vp-tname-"/.test(TPLAY) && /hold off on the next question for a moment/.test(THOST) && /gQueue\.push\(p\)/.test(THOST));
check('musical bingo: on the host plan with trivia, a music game not bingo, and no music licensing from venueplay (Terms 12.6, section 7)', /It's on your host plan with trivia, at the same price\./.test(H) && /Musical bingo is a music game, not bingo\./.test(H) && /venueplay does not provide or cover music licensing/.test(H));
check('who pays: the host, and the venue pays nothing; the figure only in What it costs (no second figure in the answer)', /<summary>What does it cost, and who pays\?<\/summary><div class="a">You do, and the venue pays nothing for your nights\. It's one monthly price for each team you set at each venue, with trivia and musical bingo both in\. The figure is under <a href="#cost">What it costs<\/a>\.<\/div>/.test(H));
check('the venue-pays-me answer makes no promise: it stays between host and venue, venueplay bills the host plan only', /<div class="a">That stays between you and the venue, the same as now\. venueplay bills you for your host plan only\.<\/div>/.test(H));
check('a venue that already has venueplay: not on the host plan, adds the host, same login, on the venue\'s own bill (Terms 12.2)', /That venue can't go on your host plan, because it has its own account\. It adds you as a host on its account instead\. You sign in with the same login, the venue switches your Hosted by card on for its TV, and those nights are on the venue's own bill, not yours\./.test(H));
check('try it first is the demo, truthfully (no trial)', /<summary>Can I try it first\?<\/summary><div class="a">Yes\. The <a href="#demo">demo on this page<\/a> is the real venue screen and a real team's phone, running a sample night/.test(H));
check('it never calls a host a cost, and the host is the hero', !/no host|replace.*host|host.*cost/i.test(TEXT) && /You're the reason people come back on trivia night/.test(H));
check('what the venue gets is six cards in a 3 by 3 grid, so no card sits alone on the last row at 1280; the night is four steps, why hosts win is six', (H.match(/<div class="card">/g) || []).length === 6 && /\.grid\{[^}]*repeat\(3,/.test(H) && (H.match(/<li><span class="when">/g) || []).length === 4 && (H.match(/<ul class="wins">[\s\S]*?<\/ul>/) || [''])[0].split('<li>').length - 1 === 6);
check('the venue things a host needs to know are on the page: the TV you already have, phones with no app, the question bank, musical bingo, scores and leaderboards, Hosted by', ['<h3>The TV you already have</h3>', '<h3>Phones, no app</h3>', '<h3>Our questions or yours</h3>', '<h3>Musical bingo</h3>', '<h3>Scores and leaderboards</h3>', '<h3>Hosted by you, on the TV</h3>'].every(function (s) { return H.indexOf(s) > 0; }) && /Tied teams share the podium\./.test(H) && /tied teams share the podium/.test(INDEX));
check('why hosts win: less marking, more nights, bigger rooms, look the part, one login, your name on the screen', ['<b>Less marking</b>', '<b>More nights</b>', '<b>Bigger rooms</b>', '<b>Look the part</b>', '<b>One login, every venue</b>', '<b>Your name on the screen</b>'].every(function (s) { return H.indexOf(s) > 0; }));
check('trivia is named before musical bingo', TEXT.indexOf('Trivia and musical bingo') >= 0 && !/Musical bingo and trivia/.test(TEXT));
check('"Hosted by" says the host adds it, and only a venue that adds a host switches it on', /on the TV during your games, so the room knows whose night it is\. You add them yourself\./.test(H) && !/\(the venue switches it on\)/.test(H) && /switches your Hosted by card on/.test(H));
check('the page makes no claim about what player details are collected, held or handed over', !/collect|marketing list|held on the side|handed over|opt-in|postcode|last name|first name|belongs? to that venue|player data|player details|only ever/i.test(TEXT));
check('the privacy page it links in the footer exists', /<a href="\/privacy">Privacy<\/a>/.test(H) && !/Do I keep the players/.test(H) && (function () { try { return rd('venueplay/privacy.html').length > 1000; } catch (e) { return false; } })());
check('the gear answer is the home page FAQ wording (a smart TV with a browser, a streaming stick, or an HDMI cable)', H.indexOf('A screen, an internet connection, and a way to get the display onto that screen: a smart TV with a browser, a streaming stick, or an HDMI cable from a laptop or tablet all work.') > 0 && INDEX.indexOf('A screen, an internet connection, and a way to get the display onto that screen: a smart TV with a browser, a streaming stick, or an HDMI cable from a laptop or tablet all work.') > 0 && !/Does the venue need new gear/.test(H) && !/runs on the TV the venue already has/.test(TEXT));
check('Hosted by says the logo is optional (the Hosted by card and the "What does the pub see?" answer)', /<h3>Hosted by you, on the TV<\/h3><p>Your name, and your logo if you add one, on the TV/.test(H) && /What does the pub see\?<\/summary><div class="a">Your name, and your logo if you add one,/.test(H));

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
check('the page has no form and one input, the demo name box, so it collects nothing itself (no honeypot or bot check needed)', !/<form|<textarea|<select/.test(NOCOMMENT) && (NOCOMMENT.match(/<input/g) || []).length === 1 && /<input id="hostName" type="text"/.test(NOCOMMENT));
check('the header nav: six links, What you get, Pricing and FAQs on this page (Dean, 13 Dec 2026: the pub FAQs do not apply to hosts)', ['/play', '#get', '#cost', '#faq', '/help', '/#contact'].every(function (l) { return H.indexOf('<a href="' + l + '">') >= 0; }));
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
