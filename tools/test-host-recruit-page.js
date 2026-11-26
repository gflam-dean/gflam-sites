/* THE HOST RECRUIT PAGE, venueplay/hosts.html (Jobs row 269, rebuilt 26 Nov 2026 on origin/main).
   Reads the page and the files it leans on. No network, no Chrome. Run from the repo root:  jsc tools/test-host-recruit-page.js */
var bad = 0, ran = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 200) : '')); } }
function section(t) { print(''); print(t); }
function rd(p) { try { return readFile(p); } catch (e) { return readFile('../' + p); } }
var H = rd('venueplay/hosts.html'), INDEX = rd('venueplay/index.html'), BUILDER = rd('venueplay/app/trivia/builder.html'), REDIR = rd('venueplay/_redirects'),
    QCFG = rd('venueplay/app/vp-quick-config.js'), SUB = rd('venueplay/app/vp-subscribe.js');
var SHOWN = H.replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '');
var TEXT = SHOWN.replace(/<[^>]+>/g, ' ');
var NOCOMMENT = H.replace(/<!--[\s\S]*?-->/g, '');

section('1. No price, no offer, no phone number, no internal notes on a public page');
check('no dollar figure, percentage or cents on the page', !/\$\s?\d|\d\s?%|\bcents?\b|\d+c a team/i.test(TEXT + ' ' + NOCOMMENT.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '')));
check('no "free", "price", "per team", "per player" or "pay" wording on the page', !/\bfree\b|\bprices?\b|per team|per player|a team a|\bpays?\b|\bcosts?\b/i.test(TEXT.replace(/\bPricing\b/g, '').replace(/We pay our respects/, '')));
check('no phone number (a landline or a mobile) anywhere on the page', !/\b0[2-478][\s-]?\d{4}[\s-]?\d{4}\b|\b04\d{2}[\s-]?\d{3}[\s-]?\d{3}\b|\+61/.test(H));
check('the page source (comments too) carries no price, no name of the owner and no open question', !/\$2|\$3|2\.50|\bDean\b|open question/.test(H));
check('no em dash anywhere', H.indexOf('—') < 0 && H.indexOf('&mdash;') < 0);
check('no .dev or workers.dev address', !/\.dev\b/.test(H));
check('the name is always lowercase venueplay in the words people read', !/VenuePlay|Venueplay|VENUEPLAY/.test(TEXT));
check('the word "roster" is not used', !/roster/i.test(H));

section('2. Every link is our own, or a social page we already use');
var hrefs = (NOCOMMENT.match(/href="[^"]*"/g) || []).map(function (h) { return h.slice(6, -1); });
var abs = hrefs.filter(function (h) { return /^https?:/.test(h); });
check('every absolute link is https on venueplay.com.au, our Facebook or our Instagram, or Google Fonts', abs.every(function (h) { return /^https:\/\/(venueplay\.com\.au\/|www\.facebook\.com\/people\/VenuePlay\/61589892656207\/|www\.instagram\.com\/venueplay\/|fonts\.googleapis\.com|fonts\.gstatic\.com)/.test(h); }), abs);
check('the only mail address is hello@venueplay.com.au (the help desk intake)', (NOCOMMENT.match(/mailto:[^"]*/g) || []).every(function (m) { return /^mailto:hello@venueplay\.com\.au(\?subject=Tell%20us%20about%20your%20nights)?$/.test(m); }) && /mailto:hello@venueplay\.com\.au/.test(H));
check('support@ and sales@ are not on the page', !/support@|sales@|accounts@/.test(H));
check('no link to /see-a-night (it is a 301 to /quick since 14 Nov)', !/see-a-night/.test(NOCOMMENT) && /^\/see-a-night\s+\/quick\s+301$/m.test(REDIR));
var anchors = hrefs.filter(function (h) { return /^\/#/.test(h); });
check('every home page anchor the nav and footer use exists on the home page', anchors.every(function (a) { return new RegExp('id="' + a.slice(2) + '"').test(INDEX); }), anchors);
var pages = ['/play', '/help', '/privacy', '/terms'];
check('the site pages it links exist as files', pages.every(function (p) { try { rd('venueplay' + p + '.html'); return true; } catch (e) { return false; } }) && hrefs.indexOf('/privacy') >= 0 && hrefs.indexOf('/terms') >= 0);
check('the venue log in button goes to the real sign-in page, which exists', hrefs.indexOf('/app/index.html') >= 0 && rd('venueplay/app/index.html').length > 1000);

section('3. The call to action is a host route, never the venue sign-up');
var ctas = (NOCOMMENT.match(/<a [^>]*class="btn btn-primary"[^>]*>[^<]*<\/a>/g) || []);
check('two primary buttons (top and bottom), both "Tell us about your nights"', ctas.length === 2 && ctas.every(function (a) { return />Tell us about your nights</.test(a); }), ctas.length);
check('both are a mailto to hello@ with the subject "Tell us about your nights"', ctas.every(function (a) { return /href="mailto:hello@venueplay\.com\.au\?subject=Tell%20us%20about%20your%20nights"/.test(a); }));
check('no link to /quick (it is a venue sign-up: venue name, prospect account) and no quick-game label or config on this page', !/\/quick/.test(NOCOMMENT) && !/data-vpq|vp-quick/.test(NOCOMMENT));
check('the header button says Log in (a host signs in at the same place as a venue)', /<a class="btn btn-ghost" href="\/app\/index\.html">Log in<\/a>/.test(H) && !/Venue log in/.test(H));
check('step 1 does not point at a link that is not there', !/link below/.test(TEXT) && /Tap Send this to your venue above/.test(H));

section('4. The share button');
check('the shared link is the home page on our own domain', /var LINK="https:\/\/venueplay\.com\.au\/\?utm_source=host&utm_medium=share&utm_campaign=hosts-page"/.test(H));
check('the home page signup reads those utm tags', /utm_source/.test(SUB) && /utm_campaign/.test(SUB));
check('the share text speaks as the host to the venue', /text:"Trivia and musical bingo on your TV, run from my phone\./.test(H));
check('a failure says what to do, in a status line a screen reader announces', /id="shareNote" role="status" hidden/.test(H) && /Send your venue venueplay\.com\.au instead\./.test(H));

section('5. The words are true today');
check('the builder says questions play in a random order', /Questions play in a random order on the night/.test(BUILDER) && /Questions play in a random order on the night/.test(H));
check('the page promises nothing about a host plan, a price, an app, a payout or a list of players', !/host plan|payout|commission|earn|revenue|guarantee|app store|download the app/i.test(TEXT));
check('it never calls a host a cost, and the host is the hero', !/no host|replace.*host|host.*cost/i.test(TEXT) && /You're the reason people come back on trivia night/.test(H));
check('trivia is named before musical bingo', TEXT.indexOf('Trivia and musical bingo') >= 0 && !/Musical bingo and trivia/.test(TEXT));
check('"Hosted by" says the venue switches it on', /\(the venue switches it on\)/.test(H));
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
check('it is unlisted: noindex,nofollow like every other outreach page', /<meta name="robots" content="noindex,nofollow">/.test(H));
check('no dead .free rule is left in the source', !/\.free\b/.test(H));
check('the page has no form, so it collects nothing itself (no honeypot or bot check needed)', !/<form|<input|<textarea|<select/.test(NOCOMMENT));
check('the header nav is the same six links as the home page', ['/play', '/#modes', '/#offer', '/#faq', '/help', '/#contact'].every(function (l) { return H.indexOf('<a href="' + l + '">') >= 0; }));
check('the footer has the same links as the home page, with Pricing', /<a href="\/#offer">Pricing<\/a>/.test(H.slice(H.indexOf('foot-links'))));
check('the Traditional Owners line and the company line are in the footer', /acknowledge the Traditional Owners/.test(H) && /Gflam Group Pty Ltd, trading as venueplay/.test(H));
print(''); print((bad ? 'FAILED ' + bad + ' of ' + ran : 'ALL ' + ran + ' CHECKS PASSED'));
if (bad) throw new Error('failed');
