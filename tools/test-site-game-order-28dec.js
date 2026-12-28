/* SITE GAME ORDER + CHRISTMAS LAST (A19 S1-S4 + K1, Mon 28 Dec 2026).

   Brand rule: trivia, musical bingo, bingo, then raffles and members draws. Trivia first, bingo never first.
   Musical bingo is a music game, never "song-based bingo". Checks:
     1. leave-behind-club.html, leave-behind.html (bowls), leave-behind-rsl.html and leave-behind-pub.html list the
        games in brand order (the pub sheet has four, no members draw), and the pink "lead" rows are the first ones
     2. index.html and nsw.html "Run it your way": the trivia and musical bingo sentence comes before the bingo one
     3. trivia-themes.html and the 4 other theme pages: Christmas trivia is the LAST theme card, and the hub meta
        description does not lead with Christmas; the generator (tools/build-trivia-theme-pages.py) says the same
     4. llms.txt: formats in brand order, no "song-based", says first month free, the annual $2.85, the host plan
        and the /hosts link (the host price stays on /hosts only, hosts-page-price.test.py 3c); no em or en dash

   Run: jsc tools/test-site-game-order-28dec.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 300) : '')); } }
function rd(p) { return readFile(p); }
function lower(s) { return s.toLowerCase(); }
var ORDER = ['trivia', 'musical bingo', 'bingo', 'raffles / meat trays', 'members / badge draw'];

print('\n== 1. leave-behinds ==');
['leave-behind-club.html', 'leave-behind.html', 'leave-behind-rsl.html', 'leave-behind-pub.html'].forEach(function (f) {
  var s = rd('venueplay/' + f);
  var rows = s.match(/<li( class="lead")?><div class="row"><span class="gname">[^<]+<\/span>/g) || [];
  var names = rows.map(function (r) { return lower(/gname">([^<]+)</.exec(r)[1]); });
  var want = f === 'leave-behind-pub.html' ? ORDER.slice(0, 4) : ORDER;   // the pub sheet has no members draw
  show(f + ': games are ' + want.join(', ') + ' in that order', names.join('|') === want.join('|'), names);
  var leads = rows.map(function (r) { return r.indexOf('class="lead"') >= 0; });
  var firstPlain = leads.indexOf(false);
  show(f + ': the lead rows come first and include trivia', leads[0] === true && (firstPlain < 0 || leads.slice(firstPlain).indexOf(true) < 0), leads);
});

print('\n== 2. Run it your way ==');
['index.html', 'nsw.html'].forEach(function (f) {
  var s = rd('venueplay/' + f);
  var m = /<strong>Run it your way<\/strong><span>([^<]+)<\/span>/.exec(s);
  var t = m ? m[1] : '';
  show(f + ': Run it your way starts with trivia', /^Trivia and musical bingo/.test(t), t);
  show(f + ': bingo, raffles and members draws still offered, after trivia', t.indexOf('Bingo, raffles and members draws as often as you like.') > t.indexOf('Trivia'), t);
});

print('\n== 3. theme pages: Christmas last ==');
['trivia-themes.html', 'music-trivia.html', 'sports-trivia.html', '80s-90s-trivia.html', 'aussie-trivia.html'].forEach(function (f) {
  var s = rd('venueplay/' + f);
  var cards = (s.match(/<a class="card" href="\/[a-z0-9-]+-trivia">/g) || []).map(function (c) { return /href="\/([^"]+)"/.exec(c)[1]; });
  show(f + ': Christmas trivia card is there and is the last card', cards.length >= 4 && cards[cards.length - 1] === 'christmas-trivia', cards);
});
var hub = rd('venueplay/trivia-themes.html');
var desc = (/name="description" content="([^"]+)"/.exec(hub) || [])[1] || '';
var ogd = (/property="og:description" content="([^"]+)"/.exec(hub) || [])[1] || '';
show('trivia-themes meta description does not lead with Christmas', desc.length > 0 && !/:\s*Christmas/.test(desc) && desc.indexOf('music') < desc.indexOf('Christmas'), desc);
show('trivia-themes og:description does not lead with Christmas', ogd.length > 0 && !/:\s*Christmas/.test(ogd) && ogd.indexOf('music') < ogd.indexOf('Christmas'), ogd);
var gen = rd('tools/build-trivia-theme-pages.py');
show('generator puts Christmas last (card_order) for the hub and the More themes block', /def card_order\(\)/.test(gen) && (gen.match(/in card_order\(\)/g) || []).length === 2);
show('generator hub description does not lead with Christmas', gen.indexOf('pubs and clubs: Christmas,') < 0);

print('\n== 4. llms.txt ==');
var L = rd('venueplay/llms.txt');
var fm = /Formats available:([\s\S]*?)\n\n/.exec(L), f = fm ? lower(fm[1].replace(/\s+/g, ' ')) : '';
var ti = f.indexOf('trivia'), mb = f.indexOf('musical bingo'), bi = f.indexOf('90-ball bingo'), ra = f.indexOf('raffles');
show('llms.txt formats: trivia, musical bingo, bingo, raffles in that order', ti >= 0 && ti < mb && mb < bi && bi < ra, f);
show('llms.txt never says song-based bingo', !/song-based/i.test(L));
show('llms.txt says first month free', /free first\s+month/i.test(L));
show('llms.txt says the annual $2.85 a player', /\$2\.85 a\s+player/.test(L) && /annual/i.test(L));
show('llms.txt says extra players are $2 and the host OKs it on screen first', /\$2 each/.test(L) && /host OKs it on screen first/.test(L) && L.indexOf('per extra head') < 0);
// the host price itself stays on /hosts only (tools/hosts-page-price.test.py 3c), so llms.txt names the plan and links it
show('llms.txt says the host plan and its first month free, and links /hosts for the price', /host plan/i.test(L) && /host's first month is free/.test(L) && L.indexOf('https://venueplay.com.au/hosts') >= 0 && !/a team a (month|week)/.test(L));
show('llms.txt has no em or en dash and no capital VenuePlay', !/[\u2013\u2014]/.test(L) && L.indexOf('VenuePlay') < 0);

if (bad) throw new Error('site game order: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
