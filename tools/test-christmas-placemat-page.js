/* CHRISTMAS PLACEMAT PAGE (INBOX 1022, 2 Dec 2026): /christmas, the download page for the Fri 4 Dec social post.

   Reads the page, the two PDFs, the preview picture and _redirects, so a broken download or a house-rule slip turns red:
     1. the files: both PDFs are real PDFs (%PDF- first, %%EOF last), one page each, A4 and A3 landscape by their
        MediaBox, under Cloudflare Pages' 25 MiB per-file limit; the preview is a real JPEG whose size matches the img tag
     2. the downloads: two plain links (no download attribute, no script), A4 first, each to its own PDF, and the
        "PDF, x MB" under each button is that file's real size
     3. house rules: no em or en dash, lowercase venueplay, no price, no venue name, no phone number, no .dev link,
        no email box or form, games in our order
     4. works with JS off and on a phone: the only inline script is the footer year, buttons are at least 44px tall,
        every picture has alt text
     5. links, tags, head: every local link is a file on the site, tags close, one h1, title and description,
        canonical and og:url are /christmas, og:image is the preview file; /xmas and /xmas.html are a 301 to /christmas
        on a line of their own; no _redirects rule takes /christmas anywhere else

   Run: jsc tools/test-christmas-placemat-page.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 300) : '')); } }
function has(path) { try { readFile(path); return true; } catch (e) { return false; } }
function bin(path) { try { return readFile(path, 'binary'); } catch (e) { return null; } }
function latin(bytes, from, to) {   // bytes -> a string one char per byte, in chunks (apply has an argument limit)
  var out = '', i = from || 0, end = to === undefined ? bytes.length : to;
  for (; i < end; i += 8192) out += String.fromCharCode.apply(null, Array.prototype.slice.call(bytes, i, Math.min(i + 8192, end)));
  return out;
}
var PG = readFile('venueplay/christmas.html');
var REDIRECTS = readFile('venueplay/_redirects');
var head = PG.slice(0, PG.indexOf('<body'));
var body = PG.slice(PG.indexOf('<body'));
var text = body.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ');
var meta = (head.match(/<(title|meta)[^>]*>[^<]*/g) || []).join(' ');
var LIMIT = 25 * 1024 * 1024;   // Cloudflare Pages: 25 MiB per file

print('\n== 1. the files ==');
var PDFS = [
  { name: 'A4', path: 'venueplay/downloads/venueplay-christmas-placemat-A4.pdf', w: 841.92, h: 594.96 },
  { name: 'A3', path: 'venueplay/downloads/venueplay-christmas-placemat-A3.pdf', w: 1191.12, h: 841.92 }
];
PDFS.forEach(function (p) {
  var b = bin(p.path);
  p.bytes = b ? b.length : 0;
  show(p.name + ' PDF is in the repo', !!b, p.path);
  if (!b) return;
  show(p.name + ' starts with %PDF- and ends with %%EOF', latin(b, 0, 5) === '%PDF-' && /%%EOF\s*$/.test(latin(b, b.length - 32)), [latin(b, 0, 8), latin(b, b.length - 16)]);
  show(p.name + ' is over 100 KB (a real placemat, not an empty file) and under the 25 MiB Pages limit', b.length > 100000 && b.length < LIMIT, b.length);
  var s = latin(b);
  var boxes = s.match(/\/MediaBox\s*\[\s*0\s+0\s+[\d.]+\s+[\d.]+\s*\]/g) || [];
  var dims = boxes.map(function (m) { var n = m.match(/[\d.]+/g); return [+n[2], +n[3]]; });
  show(p.name + ' is one landscape page of ' + p.name + ' (' + p.w + ' x ' + p.h + ' pt, within 2 pt)', dims.length === 1 && Math.abs(dims[0][0] - p.w) < 2 && Math.abs(dims[0][1] - p.h) < 2, dims);
});
var J = bin('venueplay/downloads/venueplay-christmas-placemat-preview.jpg');
var jw = 0, jh = 0;
if (J && J[0] === 0xFF && J[1] === 0xD8) {
  for (var i = 2; i < J.length - 9;) {          // walk the JPEG markers to the frame header (SOF0..SOF15, not DHT/JPG/DAC)
    if (J[i] !== 0xFF) break;
    var mk = J[i + 1], len = (J[i + 2] << 8) | J[i + 3];
    if (mk >= 0xC0 && mk <= 0xCF && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) { jh = (J[i + 5] << 8) | J[i + 6]; jw = (J[i + 7] << 8) | J[i + 8]; break; }
    i += 2 + len;
  }
}
var imgTag = (PG.match(/<img[^>]*placemat-preview[^>]*>/) || [''])[0];
var tw = +((/width="(\d+)"/.exec(imgTag) || [])[1]), th = +((/height="(\d+)"/.exec(imgTag) || [])[1]);
show('the preview is a real JPEG, under 400 KB, and its width and height match the img tag', !!J && J[0] === 0xFF && J[1] === 0xD8 && J.length < 400000 && jw === tw && jh === th && jw > 0, [J && J.length, jw, jh, tw, th]);

print('\n== 2. the downloads ==');
var links = [];
PG.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/g, function (m, attrs, inner) { if (/\.pdf"/.test(attrs)) links.push({ attrs: attrs, inner: inner }); return m; });
var hrefs = links.map(function (l) { return (/href="([^"]+)"/.exec(l.attrs) || [])[1]; });
show('exactly two PDF links, A4 then A3, each to its own file in /downloads/', hrefs.length === 2 && hrefs[0] === '/downloads/venueplay-christmas-placemat-A4.pdf' && hrefs[1] === '/downloads/venueplay-christmas-placemat-A3.pdf', hrefs);
show('the buttons say Download A4 and Download A3', links.length === 2 && /^Download A4</.test(links[0].inner) && /^Download A3</.test(links[1].inner), links.map(function (l) { return l.inner; }));
show('plain links: no download attribute, no onclick, no target (some phone viewers block them)', links.every(function (l) { return !/\b(download|onclick|target)\b/i.test(l.attrs); }), links.map(function (l) { return l.attrs; }));
function mb(n) { return (Math.round(n / 1e5) / 10).toFixed(1) + ' MB'; }
show('the size under each button is the file\'s real size (A4 ' + mb(PDFS[0].bytes) + ', A3 ' + mb(PDFS[1].bytes) + ')',
  links.length === 2 && links[0].inner.indexOf('PDF, ' + mb(PDFS[0].bytes)) >= 0 && links[1].inner.indexOf('PDF, ' + mb(PDFS[1].bytes)) >= 0,
  links.map(function (l) { return l.inner; }));

print('\n== 3. house rules ==');
show('no em dash or en dash anywhere', !/[—–]/.test(PG));
show('never a capital-V VenuePlay (outside a link address) and never "roster"', !/VenuePlay/.test(PG.replace(/href="[^"]*"/g, '')) && !/roster/i.test(text));
show('no price: no dollar sign, no "per team", no cents', !/\$/.test(text + meta) && !/per team|per player|\bcents?\b|\bAUD\b/i.test(text + meta));
// Review R2 (2 Dec): the tags are stripped but entities are not decoded, so "&#36;3 a team" passed the line above.
// Read the raw page (head and body, attributes too) for every way to write a dollar sign or the currency.
show('no price written as an entity or a currency: no &#36; &#x24; &dollar;, no AUD (A$, AU$, 3AUD), no "dollars"', !/&#0*36(?![0-9])|&#x0*24(?![0-9a-f])|&dollar;/i.test(PG) && !/\bAUD|AUD\b|\bAU?\$|\$\s?\d/.test(PG.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/(href|src)="[^"]*"/g, '')) && !/\bdollars?\b/i.test(text + meta), (PG.match(/&#0*36(?![0-9])|&#x0*24(?![0-9a-f])|&dollar;|AUD|\bdollars?\b/g) || []));
show('no venue name: no hotel, tavern, bowls club, RSL, inn or any venue we know by name', !/\b(hotel|tavern|bowls|bowlo|RSL|inn|Tugun|Wellshot|Mini ?Bar|Your Local|Deepwater|Garfield|Lunatic|Cecil|Test (Alpha|Bravo|Charlie))\b/i.test(text + meta));
show('no phone number (the 07 line is for signed-in help only)', !/\b0[2-478][\s\d]{8,}|\b1[38]00\b|\+61/.test(text));
show('no .dev or workers.dev link', !/\.dev\b/.test(PG));
show('no email box: no form, no input, no email field', !/<form\b|<input\b|type="email"/i.test(PG));
show('games in our order: trivia, musical bingo, bingo and raffles', /trivia, musical bingo, bingo and raffles/.test(text) && !/\bbingo, trivia/i.test(text));

print('\n== 4. JS off and on a phone ==');
var inl = (PG.match(/<script>([\s\S]*?)<\/script>/g) || []).map(function (s) { return s.replace(/^<script>|<\/script>$/g, ''); });
show('the only inline script is the footer year (the downloads need no script)', inl.length === 1 && /vp-year/.test(inl[0]) && (function () { try { new Function(inl[0]); return true; } catch (e) { return false; } })(), inl.length);
show('the analytics scripts the other pages load: vp-analytics.js and vp-pixel.js', /<script src="\/app\/vp-analytics\.js"><\/script>/.test(head) && /<script src="\/app\/vp-pixel\.js"><\/script>/.test(head));
var btnCss = (/\n\s*\.btn\{([^}]*)\}/.exec(PG) || [])[1] || '';
var btnMin = +((/min-height:(\d+)px/.exec(btnCss) || [])[1]);
show('the download buttons are at least 44px tall (a tap target)', btnMin >= 44, btnCss);
var imgs = PG.match(/<img\b[^>]*>/g) || [];
show('every picture has alt text', imgs.length > 0 && imgs.every(function (t) { return /\salt="[^"]{3,}"/.test(t); }), imgs.filter(function (t) { return !/\salt="[^"]{3,}"/.test(t); }));
show('the preview alt text says what is on the placemat', /alt="The placemat:[^"]*Santa[^"]*word search[^"]*maze[^"]*spot the difference[^"]*dot-to-dot/.test(imgTag), imgTag);
show('nothing in main is hidden until a script runs', !/<main[\s\S]*?(\bhidden\b|display:\s*none)[\s\S]*?<\/main>/.test(PG));

print('\n== 5. links, tags, head ==');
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
show('canonical and og:url are both https://venueplay.com.au/christmas', canon === og && canon === 'https://venueplay.com.au/christmas', [canon, og]);
show('one h1, a title ending "| venueplay" and a description of 60 to 170 characters', (PG.match(/<h1/g) || []).length === 1 && /<title>[^<]+\| venueplay<\/title>/.test(PG) && /name="description" content="[^"]{60,170}"/.test(PG));
var ogi = (/property="og:image" content="https:\/\/venueplay\.com\.au(\/[^"]+)"/.exec(PG) || [])[1];
show('og:image and twitter:image are the preview file on our own domain', ogi === '/downloads/venueplay-christmas-placemat-preview.jpg' && has('venueplay' + ogi) && PG.indexOf('name="twitter:image" content="https://venueplay.com.au' + ogi + '"') >= 0, ogi);
show('main\'s header nav, Venue log in and footer icons', /<nav class="nav-links">[\s\S]*<\/nav>/.test(PG) && />Venue log in</.test(PG) && /aria-label="venueplay on Facebook"[\s\S]*aria-label="venueplay on Instagram"/.test(PG));
var rules = REDIRECTS.split('\n').map(function (l) { return l.trim().split(/\s+/); });
function rule(a, b, c) { return rules.some(function (r) { return r.length === 3 && r[0] === a && r[1] === b && r[2] === c; }); }
show('/xmas and /xmas.html are a 301 to /christmas in _redirects, each on a line of its own (no trailing comment)', rule('/xmas', '/christmas', '301') && rule('/xmas.html', '/christmas', '301'));
show('nothing else answers at /christmas: no _redirects rule sends /christmas anywhere else', !rules.some(function (r) { return /^\/christmas(\/|\.html)?(\*|:.*)?$/.test(r[0]); }));

if (bad) throw new Error('christmas placemat page: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
