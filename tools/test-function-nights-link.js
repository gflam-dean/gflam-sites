/* FUNCTION NIGHTS LINK (Jobs row 265, 28 Dec 2026): /function-nights was live and unlinked since 30 Nov.
   Checks: every venueplay page that shares the footer links it once, as "Function nights", at the start of the
   second group of footer links (FAQs, Help, Contact; the first group keeps Trivia hosts last, so the footer stays three lines on a phone); the theme page builder
   writes the same link; sitemap.xml lists it once; the page's own share meta is complete; the page's old
   "not linked" comment is gone; PartyPlay pages do not link it.
   Run: jsc tools/test-function-nights-link.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 300) : '')); } }
function rd(p) { return readFile(p); }
var FOOTED = ['index', 'nsw', 'help', 'christmas', 'function-nights', 'trivia-themes', 'christmas-trivia', 'music-trivia', 'sports-trivia', '80s-90s-trivia', 'aussie-trivia', 'hosts'];
var LINK = '<a href="/function-nights">Function nights</a>';
var DOT = '<span class="dot" aria-hidden="true"> · </span>';
print('\n== footer link on every page that shares the footer ==');
FOOTED.forEach(function (n) {
  var t = rd('venueplay/' + n + '.html'), f = t.slice(t.indexOf('<span class="foot-links">')), g1 = f.slice(f.indexOf('</span>' + DOT) + 7);
  g1 = g1.slice(0, g1.indexOf('</span>' + DOT));
  var count = (t.match(/href="\/function-nights"/g) || []).length;
  var inFoot = (f.match(/href="\/function-nights"/g) || []).length;
  var cur = n === 'function-nights' ? '<a href="/function-nights" aria-current="page">Function nights</a>' : LINK;
  show(n + ': one "Function nights" link, first in the second footer group, before FAQs', inFoot === 1 && count >= 1 && g1.indexOf(DOT + '<span class="fg">' + cur + DOT + '<a href="' + (n === 'index' || n === 'nsw' ? '#faq' : (n === 'hosts' ? '#faq' : '/#faq')) + '">FAQs</a>') === 0, g1.slice(0, 300));
});
var THEMES = rd('tools/build-trivia-theme-pages.py');
show('the theme page builder writes the same footer link, so a rebuild keeps it', THEMES.indexOf(LINK + DOT + '<a href="/#faq">FAQs</a>') > -1);
print('\n== no PartyPlay link (lawyer row 617) ==');
var pp = ['partyplay/index.html'].filter(function (p) { try { rd(p); return true; } catch (e) { return false; } });
show('no partyplay page links /function-nights', pp.every(function (p) { return !/function-nights/.test(rd(p)); }), pp);
print('\n== sitemap ==');
var SM = rd('venueplay/sitemap.xml');
show('sitemap.xml lists https://venueplay.com.au/function-nights once', (SM.match(/<loc>https:\/\/venueplay\.com\.au\/function-nights<\/loc>/g) || []).length === 1);
show('the entry has changefreq and priority, like its neighbours', /<loc>https:\/\/venueplay\.com\.au\/function-nights<\/loc>\s*<changefreq>monthly<\/changefreq>\s*<priority>0\.[0-9]<\/priority>/.test(SM));
print('\n== share meta on the page ==');
var PG = rd('venueplay/function-nights.html');
show('og:title, og:description, og:image (1200x630, the share png), og:url, twitter card and image', /og:title" content="[^"]{10,}"/.test(PG) && /og:description" content="[^"]{60,200}"/.test(PG) && /og:image" content="https:\/\/venueplay\.com\.au\/logos\/venueplay-share\.png/.test(PG) && /og:image:width" content="1200"/.test(PG) && /og:image:height" content="630"/.test(PG) && /og:url" content="https:\/\/venueplay\.com\.au\/function-nights"/.test(PG) && /twitter:card" content="summary_large_image"/.test(PG) && /twitter:image" content="https:\/\/venueplay\.com\.au\/logos\/venueplay-share\.png/.test(PG));
show('the share picture is a file on the site', (function () { try { rd('venueplay/logos/venueplay-share.png'); return true; } catch (e) { return false; } })());
show('the page no longer says it is "Not linked from any page and not in sitemap.xml"', !/Not linked from any page/.test(PG));
if (bad) throw new Error('function nights link: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
