/* THE PUBLIC SITE, AFTER THE AUDIT OF 14 OCT 2026.

   1. The demo venue is Tugun Bowls Club, with its own logo and promo slides. Dean, 15 Oct 2026:
      "Tugun is fine as the demo" (it was swapped for an invented pub for one day). What is
      checked is that every demo screen names it the same way and every file it shows exists.
   2. The Meta pixel fired on load, so every crawler and mail scanner was a Meta visitor.
      It now waits on the same gate as Google Analytics (vpWhenHuman in vp-analytics.js).
   3. Unknown addresses answered 200 with the homepage. 404.html switches that off, so every
      route a page or an email sends people to must exist as a file or a _redirects rule.
   4. sitemap.xml, robots.txt, llms.txt and the canonical tags named www, which 301s.
   5. Internal pages without noindex; the old Tester Hub (with a personal email on it) public.
   10. unsubscribe.html wrote the opt-out on page load, so a mail scanner that runs the page
      unsubscribed people who never asked.

   The demo blocks, both analytics tags and the unsubscribe script are lifted out of the
   shipped files and RUN against stubs. Run: jsc tools/test-platform-15-oct.js (repo root). */
var ran = 0, bad = 0;
function ok(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + saw : '')); } }
function read(rel) { return readFile(rel); }
function exists(rel) { try { var b = readFile(rel, 'binary'); return !!b && b.length > 100; } catch (e) { return false; } }

/* the text from `start` to its matching close brace, skipping strings and comments */
function block(src, start) {
  var i = src.indexOf(start); if (i < 0) return null;
  var k = src.indexOf('{', i), d = 0, q = null;
  for (; k < src.length; k++) {
    var c = src[k], n = src[k + 1];
    if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
    if (c === '/' && n === '*') { k = src.indexOf('*/', k + 2) + 1; continue; }
    if (c === '/' && n === '/') { k = src.indexOf('\n', k); continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) return src.slice(src.indexOf('{', i) + 1, k); }
  }
  return null;
}
function stripComments(t) {
  return t.replace(/<!--[\s\S]*?-->/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\'"])\/\/[^\n]*/g, '$1');
}

print('== 1. every demo screen shows the same demo venue, and its files exist ==');
['musical', 'trivia', 'members', 'raffle'].forEach(function (g) {
  var src = read('venueplay/app/' + g + '/screen.html');
  var b = block(src, 'if(VP_DEMO){\n    /* The demo venue');
  if (!b) { ok(g + ': the demo block came out of the screen', false); return; }
  var tag = { textContent: '', hidden: false }, painted = null;
  var doc = { getElementById: function (id) { return id === 'venueNameTag' ? tag : null; } };
  new Function('window', 'document', 'paintVenueLogo', b)({ location: { search: '' } }, doc, function (u) { painted = u; });
  ok(g + ': the wall is named Tugun Bowls Club', tag.textContent === 'Tugun Bowls Club', tag.textContent);
  ok(g + ': and wears its logo, a file on this site', painted === '/logos/venue-tugun-bowls.png' && exists('venueplay' + painted), painted);
});
var TV = read('venueplay/tv.html');
var tvb = block(TV, 'if(DEMO){\n      setVenueName(');
ok('tv.html: the demo block came out of loadVenueScreen', !!tvb);
if (tvb) {
  var named = null, logo = null, ADS = {};
  /* The demo block now also reads names that tv.html declares OUTSIDE it (13 Nov, INBOX 356): VPDemoVenue (the real
     /app/vp-demo-venue.js, run here, not a copy), DEMO_ADS_ONLY (the real declaration line, lifted and run against the
     same window) and demoVenueRead (the live read; stubbed to record the call, because it fetches, and test-demo-venue.js
     runs that file's logic for real). tv.html must still define each of the three, checked below. */
  var VPDemoVenue = (function () { var w = {}; (function () { eval(read('venueplay/app/vp-demo-venue.js')); }).call(w); return w.VPDemoVenue; })();
  ok('tv.html: /app/vp-demo-venue.js defines VPDemoVenue (the name the demo block uses)', !!VPDemoVenue && typeof VPDemoVenue.fallbackEvents === 'function' && typeof VPDemoVenue.DEFAULT === 'object');
  ok('tv.html: it loads /app/vp-demo-venue.js', TV.indexOf('<script src="/app/vp-demo-venue.js"></script>') > 0);
  var adsOnlyLine = (TV.match(/var DEMO_ADS_ONLY\s*=[^\n]*;/) || [''])[0];
  ok('tv.html: still declares DEMO_ADS_ONLY (the stand-in lifts that line)', /^var DEMO_ADS_ONLY\s*=\s*DEMO\s*&&/.test(adsOnlyLine), adsOnlyLine);
  ok('tv.html: still defines demoVenueRead (the stand-in only records the call)', /function demoVenueRead\(logoGiven\)\{/.test(TV));
  var adsOnlyFor = function (search) {
    return new Function('DEMO', 'window', adsOnlyLine + '; return DEMO_ADS_ONLY;')(true, { location: { search: search } });
  };
  var readCalls = [];
  var runTvWith = function (search, setName, setLogo, adsObj, origin) {
    var win = { location: { search: search } };
    var DEMO_ADS_ONLY = adsOnlyFor(search);
    var fn = new Function('setVenueName', 'setVenueLogo', 'buildAds', 'startAds', 'ADS', 'location', 'window',
      'VPDemoVenue', 'DEMO_ADS_ONLY', 'demoVenueRead', 'refreshAds', 'return (function(){' + tvb + '})();');
    return fn(setName, setLogo, function () {}, function () {}, adsObj, { origin: origin }, win,
      VPDemoVenue, DEMO_ADS_ONLY, function (given) { readCalls.push(given); }, function () {});
  };
  runTvWith('', function (n) { named = n; }, function (u) { logo = u; }, ADS, 'https://venueplay.com.au');
  ok('tv.html: the plain demo does not start the live read', readCalls.length === 0, readCalls.length);
  ok('tv.html: the corner says Tugun Bowls Club', named === 'Tugun Bowls Club', named);
  ok('tv.html: the demo logo is Tugun\'s, and the file is there', logo === '/logos/venue-tugun-bowls.png' && exists('venueplay' + logo), logo);
  var imgs = (ADS.slides || []).filter(function (s) { return s.image_url; });
  /* WAS "the photo slides are still in the loop (four)". Dean, 13 Nov (INBOX 356), took the four old photo slides, the
     draws board and the raffle card OFF this wall on purpose: the loop is now the current-style What's on list from
     VPDemoVenue.fallbackEvents. The check follows the product: no photo slides, and the What's on list is there. */
  var wantEvents = JSON.stringify(VPDemoVenue.fallbackEvents(VPDemoVenue.DEFAULT.slug));
  ok('tv.html: the demo loop carries no old photo slides, draws board or raffle card (INBOX 356)', !imgs.length && !(ADS.slides || []).length && !(ADS.draws || []).length && !ADS.raffle && !ADS.raffles, imgs.length);
  ok('tv.html: the demo loop is the Tugun What\'s on list, and it is not empty', (ADS.events || []).length > 0 && JSON.stringify(ADS.events) === wantEvents, (ADS.events || []).length);
  var missing = imgs.filter(function (s) { return !exists('venueplay' + s.image_url.replace('https://venueplay.com.au', '')); });
  ok('tv.html: every photo slide is a file on this site', !missing.length, missing.map(function (s) { return s.image_url; }).join(', '));
  var logo2 = null;
  runTvWith('?logo=%2Flogos%2Fprospect.png', function () {}, function (u) { logo2 = u; }, {}, 'x');
  ok('control: ?logo=/path still puts a prospect\'s own logo up', logo2 === '/logos/prospect.png', logo2);
  /* the ads-only flavour (?ads=1): the same block, and now it hands the live read the "logo given" flag */
  readCalls.length = 0;
  var adsOnlyLogo = null;
  runTvWith('?ads=1', function () {}, function (u) { adsOnlyLogo = u; }, {}, 'x');
  ok('tv.html: ?ads=1 starts the live read once, with no logo given', readCalls.length === 1 && readCalls[0] === false, readCalls.join(','));
  ok('control: ?ads=1 is read as ads-only, a plain demo is not', adsOnlyFor('?ads=1') === true && adsOnlyFor('') === false && adsOnlyFor('?x=ads=1') === false);
  readCalls.length = 0;
  runTvWith('?ads=1&logo=%2Flogos%2Fprospect.png', function () {}, function () {}, {}, 'x');
  ok('tv.html: ?ads=1 with a logo given tells the live read not to replace it', readCalls.length === 1 && readCalls[0] === true, readCalls.join(','));
}
var SAN = read('venueplay/see-a-night.html');
var sanImgs = SAN.match(/\/logos\/ad-slides\/[a-z-]+\.jpg/g) || [];
ok('see-a-night: its four ad pictures are files on this site', sanImgs.length === 4 && sanImgs.every(function (p) { return exists('venueplay' + p); }), sanImgs.join(', '));
/* One demo venue everywhere: no page left on the invented pub of 14 Oct. */
var served = ['index.html', 'see-a-night.html', 'tv.html', 'signage.html',
  'app/musical/screen.html', 'app/trivia/screen.html', 'app/members/screen.html', 'app/raffle/screen.html'];
var stale = served.filter(function (f) { return /The Local|venue-the-local|ad-slides\/demo-/.test(stripComments(read('venueplay/' + f))); });
ok('no demo page is left on the invented pub', !stale.length, stale.join(', '));

print('\n== 2. the Meta pixel waits for a person, through the same gate as Analytics ==');
var GA = read('venueplay/app/vp-analytics.js'), PX = read('venueplay/app/vp-pixel.js');
function browse(nav, opts) {
  opts = opts || {};
  var loaded = [], human = [], store = opts.store || {};
  var win = { navigator: nav, location: { pathname: '/', host: 'venueplay.com.au', hostname: 'venueplay.com.au', search: opts.search || '' },
              localStorage: { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } } };
  win.window = win;
  win.addEventListener = function (t, fn) { human.push(fn); };
  win.removeEventListener = function () {};
  var doc = { head: { appendChild: function (el) { loaded.push(el.src); } },
              createElement: function () { return { async: false, src: '' }; },
              getElementsByTagName: function () { return [{ parentNode: { insertBefore: function (el) { loaded.push(el.src); } } }]; },
              addEventListener: function () {} };
  function runFile(src) { new Function('window', 'document', 'navigator', 'location', 'localStorage', src)(win, doc, nav, win.location, win.localStorage); }
  if (!opts.noAnalytics) runFile(GA);
  runFile(PX);
  var before = loaded.slice(), fbqBefore = !!win.fbq;
  if (!opts.noInput) human.slice().forEach(function (h) { h({ type: 'pointermove' }); });
  return { before: before, fbqBefore: fbqBefore, after: loaded, win: win };
}
var PERSON = { webdriver: false, userAgent: 'Mozilla/5.0 (iPhone) Safari/605.1' };
var ROBOT = { webdriver: true, userAgent: 'Mozilla/5.0 Chrome/127' };
function meta(list) { return list.filter(function (s) { return /connect\.facebook\.net/.test(s); }).length; }
var p = browse(PERSON);
ok('a page that has only loaded has sent Meta nothing', meta(p.before) === 0 && !p.fbqBefore, p.before.join(', '));
ok('a person moves the mouse: the pixel loads, once', meta(p.after) === 1, p.after.join(', '));
var q = (p.win.fbq && p.win.fbq.queue || []).map(function (a) { return Array.prototype.slice.call(a).join(':'); });
ok('and it counts one PageView on the VenuePlay dataset', q.indexOf('init:1587841132831183') >= 0 && q.indexOf('track:PageView') >= 0, q.join(' | '));
ok('and Analytics loads on the same move', p.after.filter(function (s) { return /googletagmanager/.test(s); }).length === 1, p.after.join(', '));
var scanner = browse(PERSON, { noInput: true });
ok('a mail scanner that opens the link and never moves: no pixel', meta(scanner.after) === 0 && !scanner.win.fbq, scanner.after.join(', '));
var robot = browse(ROBOT);
ok('an automated browser, even one that moves: no pixel', meta(robot.after) === 0, robot.after.join(', '));
var team = browse(PERSON, { search: '?noga=1' });
ok('our own team (?noga=1) is not a Meta visitor either', meta(team.after) === 0, team.after.join(', '));
var alone = browse(PERSON, { noAnalytics: true });
ok('with no gate loaded the pixel stays off rather than counting everybody', meta(alone.after) === 0, alone.after.join(', '));

print('\n== 3. every address we send people to exists, now that a miss is a real 404 ==');
var redirects = {};
read('venueplay/_redirects').split('\n').forEach(function (l) { l = l.trim(); if (l && l[0] !== '#') redirects[l.split(/\s+/)[0]] = l.split(/\s+/)[1]; });
function isFile(rel) { try { readFile('venueplay/' + rel, 'binary'); return true; } catch (e) { return false; } }
/* How Cloudflare Pages answers a path with no SPA fallback: a file, path.html, path/index.html,
   or a _redirects rule (whose target must itself resolve). */
function resolves(path, depth) {
  path = path.split('?')[0].split('#')[0];
  if (redirects[path]) return (depth || 0) < 3 && resolves(redirects[path], (depth || 0) + 1);
  var rel = path.replace(/^\//, '');
  if (rel === '') return isFile('index.html');
  if (/\/$/.test(rel)) return isFile(rel + 'index.html');
  // Most likely form first: jsc prints a line for every file it fails to open.
  if (/\.[a-z0-9]+$/i.test(rel)) return isFile(rel);
  return isFile(rel + '.html') || isFile(rel + '/index.html');
}
var ROUTES = ['/', '/tv', '/play', '/see-a-night', '/nsw', '/privacy', '/terms', '/unsubscribe', '/add-card',
  '/signage', '/training', '/screen-check', '/leave-behind', '/leave-behind-club', '/leave-behind-pub',
  '/leave-behind-rsl', '/app', '/app/', '/app/billing', '/app/hq', '/app/onboard', '/app/settings', '/app/marketing',
  '/app/trivia/host', '/app/trivia/play', '/app/trivia/screen', '/app/trivia/builder', '/app/musical/host',
  '/app/musical/play', '/app/musical/screen', '/app/raffle/host', '/app/raffle/screen', '/app/members/host',
  '/app/members/screen', '/app/topanswers/screen', '/offer', '/offer-oct',
  '/offer-nov', '/qld', '/vic', '/last-call', '/email/signature', '/llms.txt', '/robots.txt', '/sitemap.xml',
  '/data/musical-library.json', '/data/trivia-count.json', '/data/music-count.json', '/help', '/support'];
var dead = ROUTES.filter(function (r) { return !resolves(r); });
ok('every route the product and the emails use resolves to a file or a redirect (' + ROUTES.length + ')', !dead.length, dead.join(', '));
var redirectDead = Object.keys(redirects).filter(function (k) { return !resolves(redirects[k]); });
ok('every _redirects rule lands on something real', !redirectDead.length, redirectDead.join(', '));
ok('control: a made-up address does NOT resolve', !resolves('/this-does-not-exist') && !resolves('/pricing'));
var F404 = read('venueplay/404.html');
ok('404.html is at the root, so Pages answers a miss with 404 and not the homepage', F404.length > 500);
ok('and it is noindex', /<meta name="robots" content="noindex/.test(F404));
var links404 = (F404.match(/href="(\/[^"]*)"/g) || []).map(function (h) { return h.slice(6, -1); });
ok('and every link on it goes somewhere real, from any depth (absolute)', links404.length >= 4 && links404.every(function (h) { return resolves(h); }), links404.join(', '));

print('\n== 4. search engines are pointed at the address that answers ==');
['sitemap.xml', 'robots.txt', 'llms.txt', 'index.html', 'nsw.html', 'terms.html', 'privacy.html', 'see-a-night.html', 'help.html'].forEach(function (f) {
  ok(f + ' names no www address (www 301s to the bare domain)', read('venueplay/' + f).indexOf('https://www.venueplay.com.au') < 0);
});
var locs = (read('venueplay/sitemap.xml').match(/<loc>([^<]+)<\/loc>/g) || []).map(function (l) { return l.replace(/<\/?loc>/g, '').replace('https://venueplay.com.au', '') || '/'; });
ok('every sitemap address resolves', locs.length >= 5 && locs.every(function (l) { return resolves(l); }), locs.join(', '));
var llms = (read('venueplay/llms.txt').match(/https:\/\/venueplay\.com\.au(\/[^\s)]*)?/g) || []).map(function (u) { return u.replace('https://venueplay.com.au', '') || '/'; });
ok('every llms.txt link resolves (/pricing and /contact were homepage soft 404s)', llms.length >= 5 && llms.every(function (l) { return resolves(l); }), llms.join(', '));

print('\n== 5. internal pages stay out of search ==');
['leave-behind.html', 'leave-behind-club.html', 'leave-behind-pub.html', 'leave-behind-rsl.html',
 'training.html', 'signage.html', 'screen-check.html', 'unsubscribe.html'].forEach(function (f) {
  ok(f + ' is noindex', /<meta name="robots" content="noindex/.test(read('venueplay/' + f)));
});
ok('the old Tester Hub is no longer served at all', !isFile('test.html'));

print('\n== 7. the leave-behinds fit a phone and still print as A4 ==');
['leave-behind.html', 'leave-behind-club.html', 'leave-behind-pub.html', 'leave-behind-rsl.html'].forEach(function (f) {
  var css = read('venueplay/' + f);
  var phone = block(css, '@media screen and (max-width:820px)');
  ok(f + ': a screen-only rule lets the sheet shrink to the phone', !!phone && /\.sheet\{width:auto/.test(phone) && /\.cols\{grid-template-columns:1fr\}/.test(phone));
  ok(f + ': and print still gets its own A4 rule', /@media print\{/.test(css) && /@page\{size:A4 portrait/.test(css));
});

print('\n== 10. opening an unsubscribe link changes nothing; pressing the button does ==');
var UNS = read('venueplay/unsubscribe.html');
var script = (UNS.match(/<script>([\s\S]*?)<\/script>/) || [])[1];
function unsub(search) {
  var els = {}, posts = [], submit = null;
  function el(id) {
    if (!els[id]) els[id] = { id: id, value: '', textContent: '', disabled: false, hidden: {},
      classList: { _h: true, toggle: function (c, on) { this._h = !on; } },
      addEventListener: function (t, fn) { if (t === 'submit') submit = fn; }, focus: function () {} };
    return els[id];
  }
  var doc = { getElementById: el };
  var fetchSpy = function (url, init) { posts.push({ url: url, body: JSON.parse(init.body) }); return Promise.resolve({ ok: true, status: 201 }); };
  new Function('document', 'location', 'fetch', script)(doc, { search: search }, fetchSpy);
  return { els: els, posts: posts, press: function () { submit({ preventDefault: function () {} }); } };
}
var u = unsub('?e=Sam%40ThePub.com.au');
ok('a link with the address writes NOTHING on load', u.posts.length === 0, JSON.stringify(u.posts));
ok('it fills the address in for them', u.els.em.value === 'Sam@ThePub.com.au', u.els.em.value);
ok('and tells them to press the button', /Press the button/.test(u.els.lead.textContent), u.els.lead.textContent);
u.press();
ok('pressing it writes the opt-out once, lower case, marked as from the link',
   u.posts.length === 1 && u.posts[0].body.email === 'sam@thepub.com.au' && u.posts[0].body.source === 'link' &&
   /vp_unsubscribes/.test(u.posts[0].url), JSON.stringify(u.posts));
var plain = unsub('');
ok('control: no address in the link, nothing written and nothing filled in', plain.posts.length === 0 && (plain.els.em || { value: '' }).value === '');

/* 11. TRIVIA FIRST, ON THE TWO PAGES A PROSPECT SEES FIRST (Dean, 3 Nov 2026). Brand v3.2's game order is
   trivia, musical bingo, bingo, then raffles. The homepage listed "Bingo, trivia, musical bingo" in its
   title and six more places. Every run of text (between tags or quotes, comments out) that names both
   trivia and number bingo must name trivia first; a sentence saying musical bingo is "not bingo" is not a list. */
print('\n11. trivia first, and lowercase venueplay, on the homepage and /see-a-night');
function bingoFirst(src) {
  var out = [], txt = src.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  (txt.match(/[^.<>"]*\b[Bb]ingo\b[^.<>"]*/g) || []).forEach(function (seg) {
    if (/not bingo/i.test(seg)) return;
    var nb = seg.replace(/[Mm]usical bingo/g, 'musical_x').search(/\b[Bb]ingo\b/), tr = seg.toLowerCase().indexOf('trivia');
    if (nb >= 0 && tr >= 0 && nb < tr) out.push(seg.trim().slice(0, 80));
  });
  return out;
}
['venueplay/index.html', 'venueplay/see-a-night.html'].forEach(function (rel) {
  var b = bingoFirst(read(rel));
  ok(rel.split('/').pop() + ': every list of games puts trivia before bingo', b.length === 0, b.join(' | '));
});
ok('control: the scan finds a bingo-first list when there is one', bingoFirst('<p>Bingo, trivia and raffles.</p>').length === 1 && bingoFirst('<p>Musical bingo is not bingo, like trivia.</p>').length === 0);
ok('see-a-night: the venueplay in the capitals heading stays lowercase', /\.vp-h1 \.accent \{ text-transform: none; \}/.test(SAN.replace(/\/\*[\s\S]*?\*\//g, '')) && /<h1 class="vp-h1">See a night on <span class="accent">venueplay<\/span><\/h1>/.test(SAN));
/* 12. THE EMAIL SIGNATURE MAKER (/email/signature), 2 Nov 2026: Mobile is an OPTIONAL field. It starts
   empty, nobody's number is ever filled in, and with it empty the preview and the copied signature have
   no mobile line at all. The page's own script is RUN against a stub page, typing into the fields. */
print('\nTHE EMAIL SIGNATURE MAKER: MOBILE IS OPTIONAL AND STARTS EMPTY');
var SIG = read('venueplay/email/signature.html');
var mbTag = (/<input id="mb"[^>]*>/.exec(SIG) || [''])[0];
ok('the Mobile field says it is optional, starts with an empty value and has no number in it, not even as a hint',
   /<label for="mb">Mobile \(optional\)<\/label>/.test(SIG) && / value=""/.test(mbTag) && !/\d/.test(mbTag) && / autocomplete="off"/.test(mbTag), mbTag);
function sigPage(values) {
  var els = {}, CLIP = [];
  function el(id) { return els[id] || (els[id] = { id: id, value: '', innerHTML: '', textContent: '', className: '', style: {}, on: {},
    addEventListener: function (t, f) { this.on[t] = f; } }); }
  ['nm', 'rl', 'em'].forEach(function (id) { var m = new RegExp('<input id="' + id + '" value="([^"]*)"').exec(SIG); el(id).value = m ? m[1] : ''; });
  var mv = / value="([^"]*)"/.exec(mbTag); el('mb').value = mv ? mv[1] : '';
  var document = { getElementById: el };
  var window = { ClipboardItem: function (o) { this.o = o; } };
  var navigator = { clipboard: { write: function (items) { CLIP.push(items[0].o); return { then: function (f) { f(); } }; } } };
  var Blob = function (parts) { this.text = parts.join(''); };
  var Image = function () {}; var setTimeout = function () {};
  var code = SIG.slice(SIG.lastIndexOf('<script>') + 8, SIG.lastIndexOf('</script>'));
  (new Function('document', 'window', 'navigator', 'Blob', 'ClipboardItem', 'Image', 'setTimeout', code))(document, window, navigator, Blob, window.ClipboardItem, Image, setTimeout);
  var startMb = el('mb').value, startPv = el('pv').innerHTML;
  Object.keys(values || {}).forEach(function (id) { el(id).value = values[id]; el(id).on.input && el(id).on.input(); });
  el('copy').on.click && el('copy').on.click();
  return { startMb: startMb, startPv: startPv, pv: el('pv').innerHTML, copied: CLIP.length ? CLIP[0]['text/html'].text : '' };
}
var s0 = sigPage();
var hasM = function (h) { return /tel:/.test(h) || />M<\/span>/.test(h); };
ok('opened as it is: Mobile is empty and the preview has no mobile line', s0.startMb === '' && s0.startPv.length > 200 && !hasM(s0.startPv), s0.startPv.slice(0, 120));
ok('...and the copied signature has no mobile line either, while E and W are there',
   s0.copied.length > 200 && !hasM(s0.copied) && />E<\/span>/.test(s0.copied) && />W<\/span>/.test(s0.copied), s0.copied.slice(0, 120));
var s1 = sigPage({ mb: '0400 123 456' });
ok('a mobile typed in shows in the preview and the copy, as M with a tel: link',
   hasM(s1.pv) && s1.pv.indexOf('tel:0400123456') !== -1 && s1.copied.indexOf('0400 123 456') !== -1, s1.pv.slice(0, 120));
var s3 = sigPage({ mb: '   ' });
ok('a mobile that is only spaces counts as empty: no mobile line', !hasM(s3.pv) && !hasM(s3.copied), s3.pv.slice(0, 120));

/* 13. THE ACKNOWLEDGEMENT OF COUNTRY IN THE SITE FOOTER (Dean, 2 Nov 2026): the same words as the foot of
   the help desk emails (helpCountry in the billing Worker), one quiet line at the bottom of the shared
   footer on every public page that loads /app/vp-footer.css, and on no game screen, TV, phone or console.
   jsc cannot list a folder, so every page of the site is named here (git ls-files 'venueplay/**.html',
   less the email templates, on 2 Nov 2026). A new page goes in this list. */
print('\nTHE ACKNOWLEDGEMENT OF COUNTRY IN THE SITE FOOTER');
var COUNTRY_LINE = 'venueplay and The Gflam Group of Companies acknowledge the Traditional Owners of the land on which we work and create. We pay our respects to Elders past and present.';
var SITE_PAGES = ['venueplay/404.html','venueplay/add-card.html','venueplay/app/billing.html','venueplay/app/go.html','venueplay/app/hq.html','venueplay/app/index.html','venueplay/app/marketing.html','venueplay/app/members/host.html','venueplay/app/members/screen.html','venueplay/app/musical/host.html','venueplay/app/musical/play.html','venueplay/app/musical/screen.html','venueplay/app/onboard.html','venueplay/app/purchase-raffle/index.html','venueplay/app/raffle/host.html','venueplay/app/raffle/screen.html','venueplay/app/report.html','venueplay/app/settings.html','venueplay/app/topanswers/screen.html','venueplay/app/trivia/builder.html','venueplay/app/trivia/host.html','venueplay/app/trivia/play.html','venueplay/app/trivia/screen.html','venueplay/email/signature.html','venueplay/help.html','venueplay/index.html','venueplay/kids.html','venueplay/leave-behind-club.html','venueplay/leave-behind-pub.html','venueplay/leave-behind-rsl.html','venueplay/leave-behind.html','venueplay/live-here-now.html','venueplay/nsw.html','venueplay/play.html','venueplay/privacy.html','venueplay/prospect/cancel/index.html','venueplay/screen-check.html','venueplay/see-a-night.html','venueplay/signage.html','venueplay/terms.html','venueplay/training.html','venueplay/tv.html','venueplay/unsubscribe.html'];
var footPages = [], wrongFoot = [], strays = [];
SITE_PAGES.forEach(function (rel) {
  var src = read(rel), uses = /<link rel="stylesheet" href="\/app\/vp-footer\.css">/.test(src);
  var foot = (/<footer>[\s\S]*?<\/footer>/.exec(src) || [''])[0];
  if (uses) {
    footPages.push(rel.replace('venueplay/', ''));
    var tag = '<p class="wrap foot-country">' + COUNTRY_LINE + '</p>';
    if (foot.split(tag).length !== 2 || foot.lastIndexOf(tag) + tag.length + '\n</footer>'.length !== foot.length) wrongFoot.push(rel);
  } else if (src.indexOf('acknowledge the Traditional Owners') !== -1) strays.push(rel);
});
var mainEmail = read('venueplay-backend/worker/venueplay-api-FULL.js');
ok('every page with the shared footer (home, the offer and state page, help, terms, privacy) is found, so the next check is not checked against nothing',
   ['index.html', 'nsw.html', 'help.html', 'terms.html', 'privacy.html'].every(function (p) { return footPages.indexOf(p) !== -1; }), footPages.join(', '));
ok('...and each carries the Acknowledgement of Country once, word for word, as the last line inside its footer', footPages.length >= 5 && wrongFoot.length === 0, wrongFoot.join(', '));
ok('the words are the help desk email\'s own, so the site and the email cannot drift apart',
   mainEmail.indexOf("(pp ? 'PartyPlay' : 'venueplay') + ' and The Gflam Group of Companies acknowledge the Traditional Owners of the land on which we work and create. We pay our respects to Elders past and present.'") !== -1);
ok('no game screen, TV, phone, console or HQ page carries it (only the public footer does)', strays.length === 0 && SITE_PAGES.length >= 40, strays.join(', '));
var FCSS = read('venueplay/app/vp-footer.css');
var fc = (/footer \.foot-country\{([^}]*)\}/.exec(FCSS) || ['', ''])[1];
ok('the line is small, quiet, centred and in normal case at every width (the rule sits outside the phone-width query)',
   /text-align:center/.test(fc) && /text-transform:none/.test(fc) && /font-size:12px/.test(fc) && /color:#8E8E98/.test(fc) && /margin:30px auto 0/.test(fc)
   && FCSS.indexOf('footer .foot-country{') < FCSS.indexOf('@media'), fc);

print('\n' + (ran - bad) + ' of ' + ran + ' checks passed');
if (bad) throw new Error(bad + ' platform checks failed');
