/* FUNCTION NIGHTS PAGE (Jobs row 265, 18 Nov 2026): /function-nights, for venues with a function room.

   Reads the page and the code each of its claims rests on, so a claim that stops being true turns red:
     1. house rules: no em dash, lowercase venueplay, no price, no offer code, no phone number, no .dev link
     2. every claim has its feature on the site today: Create your own with a picture, Search a topic,
        a Ready-made night, swap a question, team names, the podium, musical bingo in the home page's words,
        paper answer sheets as the home page offers them,
        the four games on the home page, the free month and #offer on the home page
     3. it ends at the sign-up: both buttons go to /#claim tagged utm_source=seo&utm_medium=functions-page,
        and the home page still has id="claim"
     4. every local link and picture is a file on the site; the tags close; canonical and og:url agree;
        the one inline script parses; main's nav, footer icons and share meta

   Run: jsc tools/test-function-nights-page.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 300) : '')); } }
function has(path) { try { readFile(path); return true; } catch (e) { return false; } }
var PG = readFile('venueplay/function-nights.html');
var HOME = readFile('venueplay/index.html');
var BUILDER = readFile('venueplay/app/trivia/builder.html');
var TPLAY = readFile('venueplay/app/trivia/play.html'), TSCREEN = readFile('venueplay/app/trivia/screen.html');
var MPLAY = readFile('venueplay/app/musical/play.html');
var head = PG.slice(0, PG.indexOf('<body'));
var body = PG.slice(PG.indexOf('<body'));
var text = body.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ');
var meta = (head.match(/<(title|meta)[^>]*>[^<]*/g) || []).join(' ');

print('\n== 1. house rules ==');
show('no em dash or en dash anywhere', !/[—–]/.test(PG));
show('never a capital-V VenuePlay (outside a link address: main\'s Facebook page URL has one), and no "roster"', !/VenuePlay/.test(PG.replace(/href="[^"]*"/g, '')) && !/roster/i.test(text));
show('no price on the page (pricing is a link to the home page)', !/\$\s*\d/.test(text + meta));
show('no offer code and no "offer" wording', !/[A-Z]{2,4}-[A-Z]{3}-20\d\d/.test(PG) && !/\boffer\b/i.test(text));
show('no phone number (the 07 line is for signed-in help only)', !/\b0[2-478][\s\d]{8,}|\b1[38]00\b|\+61/.test(text));
show('no .dev or workers.dev link', !/\.dev\b/.test(PG));

print('\n== 2. every claim has its feature today ==');
show('"Create your own" with a picture is in the trivia builder', /Create your own/.test(PG) && /Create your own/.test(BUILDER) && /ownImg/.test(BUILDER));
show('"saved to your venue": the builder says own questions are saved to the venue only', /saved to your venue/.test(PG) && /saved to your venue only/i.test(BUILDER));
show('"Search a topic" is in the builder', /Search a topic/.test(PG) && /Search a topic/.test(BUILDER));
show('"a ready-made night" is in the builder', /ready-made night/i.test(PG) && /Ready-made night/.test(BUILDER));
show('"swap any you don\'t like": library questions can be swapped', /Swap any/.test(PG) && /swapped or removed/i.test(BUILDER));
show('teams pick a team name on the phone', /team name/.test(PG) && /Team name/.test(TPLAY));
show('the podium is on the trivia TV', /podium/.test(PG) && /podium/i.test(TSCREEN));
show('the leaderboard is on the TV', /leaderboard is on the TV|leaderboard on the TV/.test(PG) && /leaderboard/i.test(TSCREEN));
show('musical bingo in the home page\'s own words: "players mark the track when it drops", and the phone has a tap per song', /players mark the track when it drops/.test(PG) && /Players mark the track when it drops/.test(HOME) && /Tap a song when you hear it/.test(MPLAY));
show('paper answer sheets, as the home page offers them: the host adds a paper team\'s score', /paper answer sheet, and the host adds their score to the leaderboard/.test(PG) && /the host adds their score to the leaderboard/.test(HOME) && !/no answer sheets|adding up sheets/i.test(text));
show('the four games, in our order, are the home page\'s own words', /trivia, musical bingo, bingo and raffles/.test(PG) && /trivia, musical bingo, bingo and raffles/i.test(HOME));
show('"your first month is free" and #offer: both on the home page', /first month is free/.test(PG) && /free month/.test(HOME) && /id="offer"/.test(HOME) && /href="\/#offer"/.test(PG));
show('no "round" promise: the trivia builder has no rounds, questions play in a random order', !/\bround/i.test(text + meta));
show('"a random order on the night": the builder says questions play in a random order', /random order on the night/.test(PG) && /Questions play in a random order on the night/.test(BUILDER));
show('no claim about a host plan, a price per player or a player cap', !/host plan|per player|players max|up to \d+ players/i.test(text));

print('\n== 3. it ends at the sign-up ==');
var ctas = PG.match(/href="([^"]*#claim)"/g) || [];
show('two Start your free month buttons, both to the home page sign-up', ctas.length === 2 && (PG.match(/>Start your free month</g) || []).length === 2, ctas);
show('both tagged utm_source=seo, utm_medium=functions-page, utm_campaign=function-nights', ctas.every(function (c) { return c.indexOf('href="/?utm_source=seo&amp;utm_medium=functions-page&amp;utm_campaign=function-nights#claim"') === 0; }), ctas);
show('the home page still has the claim form (id="claim")', /id="claim"/.test(HOME));

print('\n== 4. links, tags, head ==');
var missing = [];
(PG.match(/(?:href|src)="(\/[^"#?]*)/g) || []).forEach(function (m) {
  var p = m.replace(/^(href|src)="/, ''); if (p === '/') p = '/index.html';
  var f = 'venueplay' + p;   // a path with no extension is a page: /help is help.html (pretty URLs)
  if (!(/\.[a-z0-9]+$/i.test(f) ? has(f) : has(f + '.html'))) missing.push(p);
});
show('every local link and picture is a file on the site', missing.length === 0, missing);
var stack = [], wrong = [], VOID = { meta: 1, link: 1, img: 1, br: 1, hr: 1, input: 1 };
PG.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<(\/?)([a-zA-Z0-9]+)[^>]*?(\/?)>/g, function (m, close, tag, self) {
  tag = tag.toLowerCase(); if (VOID[tag] || self || tag === '!doctype') return m;
  if (!close) stack.push(tag); else if (stack[stack.length - 1] === tag) stack.pop(); else wrong.push('</' + tag + '> after <' + stack[stack.length - 1] + '>');
  return m; });
show('every tag is closed, in order', wrong.length === 0 && stack.length === 0, wrong.concat(stack));
var canon = (/rel="canonical" href="([^"]+)"/.exec(PG) || [])[1], og = (/property="og:url" content="([^"]+)"/.exec(PG) || [])[1];
show('canonical and og:url are both https://venueplay.com.au/function-nights', canon === og && canon === 'https://venueplay.com.au/function-nights', [canon, og]);
show('one h1, a title and a description', (PG.match(/<h1/g) || []).length === 1 && /<title>[^<]+venueplay<\/title>/.test(PG) && /name="description" content="[^"]{60,170}"/.test(PG));
var inl = (PG.match(/<script>([\s\S]*?)<\/script>/g) || []).map(function (s) { return s.replace(/^<script>|<\/script>$/g, ''); });
var parsed = inl.every(function (src) { try { new Function(src); return true; } catch (e) { return false; } });
show('the inline script parses', inl.length === 1 && parsed);
show('main\'s header nav, footer icons and share meta: Pricing in the nav, Venue log in, Facebook and Instagram, og:image size, twitter:image', /<nav class="nav-links">[\s\S]*href="\/#offer">Pricing<[\s\S]*<\/nav>/.test(PG) && />Venue log in</.test(PG) && /class="foot-social"[\s\S]*aria-label="venueplay on Facebook"[\s\S]*aria-label="venueplay on Instagram"/.test(PG) && /og:image:width" content="1200"/.test(head) && /name="twitter:image"/.test(head));

if (bad) throw new Error('function nights page: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
