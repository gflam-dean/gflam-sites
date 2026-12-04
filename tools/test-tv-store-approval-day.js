/* THE DAY SAMSUNG OR LG APPROVES THE venueplay TV APP (Jobs row 198, 30 Nov 2026).

   Row 198: "Store links into /tv as each TV app is approved (Google 1.3, LG, Samsung)". The 18 Nov
   check found the gap: putting the store's address into VPTvType.STORES (venueplay/app/vp-tvtype.js,
   the one place the comment says to change) flips the TV setup card, but two lines of the NSW page
   (venueplay/nsw.html, the tick list and the "What do I need to run it?" answer) are typed text and
   would keep saying "Samsung and LG TV apps are coming soon" to every publican reading it. Samsung
   1.0.3 was resubmitted on 30 Nov (row 618), so that day may be close.

   This RUNS the real code (no browser, no network):
     venueplay/app/vp-tvtype.js   setup() for a Samsung and an LG, today and with each store live
     venueplay/tv.html            tvStoresFit, lifted out of the page, on a stand-in DOM
   and reads every venueplay page for store words and links:
     - TODAY: a store with no address is never a link anywhere (no dead "Get it" button), and every
       Google Play link on the site is the one in STORES
     - APPROVAL DAY, simulated on a copy of vp-tvtype.js with the store's address filled in: the TV
       card says "Get the venueplay TV app", the store button is a real link, and the other store (no
       address) is still never named (Dean, 1 Dec 2026: the card's "coming soon" line is gone); AND the page guard below names the NSW lines that still say coming
       soon, so the day the address goes in, this suite is red until those words are changed too
     - the page guard on the REAL STORES: no page says a live store's app is coming soon

   Run from the repo root:  jsc tools/test-tv-store-approval-day.js
*/
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 300))); } }
function liftFrom(text, n, label) {
  var i = text.indexOf('function ' + n + '(');
  if (i < 0) throw new Error('cannot find ' + n + ' in ' + label + ': a test that cannot find its subject cannot fail');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}

var TT = readFile('venueplay/app/vp-tvtype.js'), TV = readFile('venueplay/tv.html');
var BRAND = { samsung: 'Samsung', lg: 'LG' };
var STORE_HOST = { play: /^https:\/\/play\.google\.com\//, samsung: /^https:\/\/[a-z.]*samsung(apps)?\.com\//, lg: /^https:\/\/[a-z.]*lg(appstv|content)?\.com\//i };

function loadTvType(text) { var w = {}; (new Function('window', text))(w); return w.VPTvType; }
function withLive(text, store, url) {   // a copy of vp-tvtype.js with one store's address filled in
  var re = new RegExp('(' + store + ':\\s*\\{[^}]*url:\\s*)""');
  if (loadTvType(text).STORES[store].url) return text;   // already live: the real address is the test
  if (!re.test(text)) throw new Error('cannot find the empty url of ' + store + ' in vp-tvtype.js STORES');
  return text.replace(re, '$1"' + url + '"');
}

/* The stand-in page for tvStoresFit: the badge it touches, and insertBefore beside it. Since 1 Dec 2026 (Dean, T4)
   the card has no "coming soon" line and no store box: a store with no address is never named. */
function page() {
  function el(id) { return { id: id, hidden: false, style: { display: '' }, textContent: '', attrs: {}, setAttribute: function (k, v) { this.attrs[k] = v; } }; }
  var P = { tvPlayLink: el('tvPlayLink'), inserted: [] };
  P.tvPlayLink.parentNode = { insertBefore: function (node, before) { P.inserted.push({ node: node, before: before && before.id }); } };
  return P;
}
function runFit(T, stores) {
  var P = page();
  var src = liftFrom(TV, 'tvStoresFit', 'tv.html');
  var fit = (new Function('window', '$', 'document', src + '\nreturn tvStoresFit;'))(
    { VPTvType: T }, function (id) { return P[id] || null; },
    { createElement: function (tag) { return { tag: tag, attrs: {}, className: '', textContent: '', setAttribute: function (k, v) { this.attrs[k] = v; } }; } });
  fit(stores);
  return P;
}

/* THE PAGE GUARD: every place on the site that says a store's app is coming soon, or links to a store. */
function siteFiles() {
  // every venueplay file that names a TV store or links to one (git grep -il 'samsung|play.google.com/store|lg content|lgappstv', 30 Nov 2026)
  var list = ['venueplay/index.html', 'venueplay/nsw.html', 'venueplay/tv.html', 'venueplay/app/billing.html', 'venueplay/app/hq.html',
              'venueplay/app/musical/screen.html', 'venueplay/app/sound-help.html', 'venueplay/app/vp-drawstyle.js', 'venueplay/app/vp-firstrun.js',
              'venueplay/app/vp-oldtv.js', 'venueplay/app/vp-supabase-oldtv.js', 'venueplay/app/vp-tvapp.js', 'venueplay/app/vp-tvpaired.js'];
  return list.map(function (f) { var t = readFile(f); return { f: f, text: t, said: uncomment(t) }; });
}
/* What a reader sees: /* comments *\/ and <!-- comments --> blanked, newlines kept so line numbers hold. */
function uncomment(t) {
  var blank = function (m) { return m.replace(/[^\n]/g, ' '); };
  return t.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/<!--[\s\S]*?-->/g, blank);
}
function soonLines(files, S) {
  var out = [];
  files.forEach(function (p) {
    (p.said || uncomment(p.text)).split('\n').forEach(function (line, i) {
      var plain = line.replace(/<[^>]+>/g, ' ');
      ['samsung', 'lg'].forEach(function (k) {
        if (!S[k] || !S[k].url) return;
        var name = new RegExp('\\b(' + BRAND[k] + '|' + S[k].name.replace(/ /g, '\\s+') + ')\\b');
        // the line names the store or brand AND says coming soon (e.g. "Samsung and LG TV apps are coming soon")
        if (name.test(plain) && /coming soon/i.test(plain) && !/^\s*\/\//.test(line)) out.push(p.f + ':' + (i + 1) + ' (' + k + ')');
      });
    });
  });
  return out;
}
function storeLinks(files) {
  var out = [];
  files.forEach(function (p) {
    var re = /href="(https?:\/\/[^"]+)"/g, m;
    while ((m = re.exec(p.text))) {
      var u = m[1];
      if (/play\.google\.com\/store/.test(u)) out.push({ f: p.f, store: 'play', url: u });
      else if (/samsung/i.test(u) && /apps|store/i.test(u)) out.push({ f: p.f, store: 'samsung', url: u });
      else if (/lgappstv|lgcontent|lg\.com\/.*(app|store)/i.test(u)) out.push({ f: p.f, store: 'lg', url: u });
    }
  });
  return out;
}

var T = loadTvType(TT);
check('vp-tvtype.js loads and has STORES for play, samsung and lg', !!(T && T.STORES && T.STORES.play && T.STORES.samsung && T.STORES.lg && T.setup));
var FILES = siteFiles();
check('the page list reads (nsw.html, tv.html and the home page are on it)', FILES.length >= 5 && ['venueplay/nsw.html', 'venueplay/tv.html', 'venueplay/index.html'].every(function (f) { return FILES.some(function (p) { return p.f === f; }); }), FILES.map(function (p) { return p.f; }));

print('\nToday');
['play', 'samsung', 'lg'].forEach(function (k) {
  var u = T.STORES[k].url;
  check(k + ': the address is empty or a real https address on its own store', u === '' || STORE_HOST[k].test(u), u);
});
var LINKS = storeLinks(FILES);
check('a store with no address is never linked from any page (no dead Get it button)', LINKS.filter(function (l) { return !T.STORES[l.store].url; }).length === 0, LINKS.filter(function (l) { return !T.STORES[l.store].url; }));
check('every Google Play link on the site is the one in STORES', LINKS.filter(function (l) { return l.store === 'play'; }).length >= 2 && LINKS.filter(function (l) { return l.store === 'play' && l.url !== T.STORES.play.url; }).length === 0, LINKS.filter(function (l) { return l.store === 'play'; }).map(function (l) { return l.f + ' ' + l.url; }));
var today = soonLines(FILES, T.STORES);
check('no page says a LIVE store\'s app is coming soon (when Samsung or LG gets its address, change these lines too)', today.length === 0, today);
// 5 Dec 2026 (audit dry run W1): the NSW page's two "Samsung and LG TV apps are coming soon." lines are gone too (the same
// decision as the TV card, Dean 1 Dec 2026, item T4). So no page may say Samsung or LG is coming soon even BEFORE a store
// has its address: the guard is run as if both stores were live.
var anyDay = soonLines(FILES, { samsung: { name: T.STORES.samsung.name, url: 'https://x' }, lg: { name: T.STORES.lg.name, url: 'https://y' } });
check('no page says the Samsung or LG app is coming soon, address or not (nsw.html tick list and "What do I need" answer included)', anyDay.length === 0, anyDay);

['samsung', 'lg'].forEach(function (k) {
  print('\nApproval day, simulated: ' + T.STORES[k].name + ' gets its address');
  var fake = k === 'samsung' ? 'https://www.samsung.com/au/apps/venueplay-tv' : 'https://us.lgappstv.com/main/tvapp/detail?appId=venueplay';
  var L = loadTvType(withLive(TT, k, fake));
  var s = L.setup(k);
  check(k + ' TV card: "Get the venueplay TV app" in ' + L.STORES[k].name + ', no coming soon', /Get the venueplay TV app/.test(s.appHead) && !/coming soon/.test(s.appHead + s.appText) && s.stores.join() === k, s);
  var P = runFit(L, [k]);
  var a = P.inserted[0] && P.inserted[0].node;
  check(k + ' TV card: the store button is a real link to the address, beside the hidden Google Play badge',
        !!a && a.tag === 'a' && a.attrs.href === L.STORES[k].url && a.textContent === 'Get it on ' + L.STORES[k].name && P.inserted[0].before === 'tvPlayLink' && P.tvPlayLink.style.display === 'none', { a: a, play: P.tvPlayLink.style.display });
  var other = k === 'samsung' ? 'lg' : 'samsung';
  var Q = runFit(L, L.setup('unknown').stores);
  check(k + ' on a TV it cannot tell: the Google Play badge, no other store button, ' + L.STORES[other].name + ' (no address) never named',
        Q.tvPlayLink.style.display === '' && Q.inserted.length === 0, { play: Q.tvPlayLink.style.display, inserted: Q.inserted.length });
  var O = L.setup(other);
  check(k + ' approved: the ' + BRAND[other] + ' card still names no store and has no app half',
        O.app === 'hide' && !O.stores && !/coming soon/i.test([O.head, O.text, O.appHead, O.appText].join(' ')), O);
  var guard = soonLines(FILES, L.STORES), typed = [];
  // an independent, plainer read of the same files: a line where the brand comes before "coming soon"
  FILES.forEach(function (p) { p.said.split('\n').forEach(function (line, i) {
    if (/^\s*\/\//.test(line)) return;
    if (new RegExp('\\b' + BRAND[k] + '\\b[^<]*coming soon', 'i').test(line.replace(/<[^>]+>/g, ' '))) typed.push(p.f + ':' + (i + 1) + ' (' + k + ')');
  }); });
  check(k + ': the page guard names every typed line that would still say ' + BRAND[k] + ' is coming soon (so this suite goes red that day)',
        T.STORES[k].url !== '' || typed.every(function (t) { return guard.indexOf(t) >= 0; }), { typed: typed, guard: guard });
});

print('\nThe page guard, on made-up pages');
var MADE = [{ f: 'x.html', text: '<p>Samsung and LG TV apps are coming soon.</p>\n<p>Coming soon: <b>LG Content Store</b></p>\n  /* Samsung coming soon in a comment */\n<p>Bingo is coming soon</p>' }];
var g1 = soonLines(MADE, { samsung: { name: 'Samsung Apps', url: 'https://x' }, lg: { name: 'LG Content Store', url: '' } });
check('a live Samsung: the typed "Samsung and LG ... coming soon" line is found, the comment and the bingo line are not', g1.join() === 'x.html:1 (samsung)', g1);
var g2 = soonLines(MADE, { samsung: { name: 'Samsung Apps', url: '' }, lg: { name: 'LG Content Store', url: 'https://y' } });
check('a live LG: both LG lines are found, across a tag', g2.join() === 'x.html:1 (lg),x.html:2 (lg)', g2);
check('a store link is read', storeLinks([{ f: 'y.html', text: '<a href="https://play.google.com/store/apps/details?id=z">x</a>' }])[0].store === 'play');

print('');
print(fails ? (fails + ' of ' + ran + ' checks FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
