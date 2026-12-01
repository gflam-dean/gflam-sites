/* TWO OF DEAN'S FRIDAY YESES (1 Dec 2026, "friday three yes"), pinned.

   T4: "TV setup card says 'Samsung Apps and LG Content Store: coming soon'. OK to drop that line until a store
       approves us?" YES. The /tv "Set up this screen" card names no app people cannot find: no coming-soon
       line, no coming-soon store box, and a Samsung or LG with no store address gets the browser steps only.
       The day a store address goes into VPTvType.STORES the card offers it (tools/test-tv-store-approval-day.js).
       NOT changed here (Dean did not ask): the NSW page's "Samsung and LG TV apps are coming soon" lines.
   P8: "Bingo join page: OK to show players only 'Help' in the top menu?" YES. The website bar on /play's code
       screen (#webBar, shown only while the code screen is up) has one link, Help, to the players' help, on a
       phone too. The in-game menu (Help, display settings, Leave game) and every other page's menu are unchanged.

   Reads the real files and runs the real code (vp-tvtype.js setup, tv.html tvStoresFit and tvSetupFits); no
   browser, no network. Run from the repo root:  jsc tools/test-tv-card-player-menu.js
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
/* What a reader sees: comments blanked. */
function said(t) { return t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/^\s*\/\/.*$/mg, ' '); }
function between(t, open, closeTag, label) {
  var i = t.indexOf(open); if (i < 0) throw new Error('cannot find ' + label);
  var j = t.indexOf(closeTag, i); if (j < 0) throw new Error('cannot find the end of ' + label);
  return t.slice(i, j + closeTag.length);
}
function links(html) { var out = [], re = /<a\b([^>]*)>([\s\S]*?)<\/a>/g, m; while ((m = re.exec(html))) { var h = /href="([^"]*)"/.exec(m[1]); out.push(m[2].replace(/<[^>]+>/g, '').trim() + '>' + (h ? h[1] : '')); } return out; }

var TV = readFile('venueplay/tv.html'), TT = readFile('venueplay/app/vp-tvtype.js');
var PLAY = readFile('venueplay/play.html'), HOME = readFile('venueplay/index.html'), HELP = readFile('venueplay/help.html');

print('T4. The TV setup card names no app people cannot find');
var w = {}; (new Function('window', TT))(w); var T = w.VPTvType;
check('CONTROL: vp-tvtype.js loads, Samsung Apps and the LG Content Store still have no address (so the card must not name them)',
      !!(T && T.setup && T.STORES) && T.STORES.samsung.url === '' && T.STORES.lg.url === '' && /^https:\/\/play\.google\.com\//.test(T.STORES.play.url));
var panel = between(TV, '<div class="pairpanel hidden" id="pairPanel">', '<div class="pt-code"', 'the set up card');
check('the card as written says nothing is "coming soon" and names neither Samsung Apps nor the LG Content Store',
      !/coming soon/i.test(said(panel)) && !/Samsung|LG Content Store/.test(said(panel)), said(panel).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/\s+/g, ' ').slice(0, 300));
check('no "coming soon" anywhere tv.html can put on the wall (markup, CSS and script, comments aside)', !/coming soon/i.test(said(TV)));
check('the coming-soon line and store box are gone, CSS and all (no empty gap left in the card)',
      !/id="suSoon"|id="suStore"|id="suStoreName"/.test(TV) && !/\.su-soon|\.su-store/.test(said(TV)));
var ALL = ['app', 'samsung', 'lg', 'firetv', 'googletv', 'chromecast', 'sony', 'philips', 'hisense', 'tcl', 'othertv', 'apple', 'pc', 'mobile', 'unknown', 'nonsense'];
var bad = ALL.filter(function (k) { var s = T.setup(k); return /coming soon|Samsung Apps|LG Content Store/i.test([s.head, s.text, s.appHead, s.appText].join(' ')); });
check('every kind of TV: no setup words say "coming soon" or name a store with no address', bad.length === 0, bad);
['samsung', 'lg'].forEach(function (k) {
  var s = T.setup(k);
  check((k === 'lg' ? 'an LG' : 'a Samsung') + ' TV today: the app half comes off and the browser steps stay (as a Fire TV)',
        s.app === 'hide' && !s.stores && /^On this /.test(s.head) && /screen code/.test(s.text), s);
});

/* tvSetupFits + tvStoresFit on a stand-in card */
function El() { var e = { style: {}, innerHTML: '', attrs: {}, kids: {} }; e.querySelector = function (q) { return e.kids[q] || null; }; e.setAttribute = function (k, v) { e.attrs[k] = v; }; return e; }
function card() {
  var app = El(), code = El(), pp = El(), play = El(), added = [];
  app.kids['.su-head'] = El(); app.kids['.su-head'].innerHTML = 'Got a TV with Google Play? <b>Get the venueplay TV app</b>';
  app.kids['.su-text'] = El(); code.kids['.su-head'] = El(); code.kids['.su-text'] = El();
  play.parentNode = { insertBefore: function (n) { added.push(n); } };
  return { suApp: app, suCode: code, pairPanel: pp, tvPlayLink: play, added: added };
}
var C;
var fit = (new Function('window', '$', 'document', liftFrom(TV, 'tvStoresFit', 'tv.html') + liftFrom(TV, 'tvSetupFits', 'tv.html') + '\nreturn tvSetupFits;'))(
  { VPTvType: T }, function (id) { return C[id] || null; }, { createElement: function () { return El(); } });
C = card(); fit('pc');
check('a computer (and any TV it cannot tell): the Google Play badge, the only store, nothing added beside it',
      C.tvPlayLink.style.display === '' && C.added.length === 0 && C.suApp.style.display !== 'none');
C = card(); fit('samsung');
check('a Samsung through the real card code: the app half hidden, no store button added', C.suApp.style.display === 'none' && C.added.length === 0);
check('the card still offers Google Play and the screen code (both halves as before)',
      /id="tvPlayLink" href="https:\/\/play\.google\.com\/store\/apps\/details\?id=au\.com\.venueplay\.tv"/.test(panel) && /id="tvSetupCode"/.test(panel) && /Got a TV with Google Play\?/.test(panel));

print('\nP8. The bingo join page (/play code screen): the top menu is only Help');
var bar = between(PLAY, '<header class="webbar" id="webBar"', '</header>', 'the website bar on /play');
var nav = between(bar, '<nav', '</nav>', 'the bar\'s nav');
check('the menu has exactly one item, Help, to the players\' help', JSON.stringify(links(nav)) === JSON.stringify(['Help>/help#player']), links(nav));
check('the bar has nothing else to tap but our logo (home): no Game modes, Pricing or Venue log in',
      JSON.stringify(links(said(bar))) === JSON.stringify(['>/', 'Help>/help#player']) && !/Game modes|Pricing|Venue log in|\/app\/index\.html/.test(said(bar)), links(said(bar)));
var css = said(between(PLAY, '<style>', '</style>', 'play.html styles'));
check('Help shows on a phone too (no rule hides the bar\'s link at phone width)', !/\.webbar nav \.wb-n\{display:none\}/.test(css) && /\.webbar nav \.wb-n\{display:inline-block/.test(css));
check('the help page opens on the players\' half for #player', /id="player" role="tabpanel"/.test(HELP) && /h === 'player'/.test(HELP));
check('the in-game menu is unchanged: Help (vp-help.js, patron), the display settings and Leave game',
      /<script src="\/app\/vp-help\.js" data-mode="patron"/.test(PLAY) && /id="leaveBtn">Leave game</.test(PLAY) && /id="lightChk"/.test(PLAY) && /id="fsBtn"/.test(PLAY));
check('the code screen keeps its "Want this at your venue?" link (page body, not the menu; Dean did not ask)', /<p class="vp-venuelink"><a href="\/">Want this at your venue\?<\/a><\/p>/.test(PLAY));

print('\nNeighbours: every other page\'s menu is unchanged');
function siteNav(t, label) { return links(between(t, '<nav class="nav-links">', '</nav>', label + ' nav')); }
check('the home page menu: Play, Game modes, Pricing, FAQs, Help, Contact, and Venue log in beside it',
      JSON.stringify(siteNav(HOME, 'home')) === JSON.stringify(['Play>/play', 'Game modes>#modes', 'Pricing>#offer', 'FAQs>#faq', 'Help>/help', 'Contact>#contact']) &&
      /<\/nav>\s*<a class="btn btn-ghost" href="\/app\/index\.html">Venue log in<\/a>/.test(HOME), siteNav(HOME, 'home'));
check('the help page menu: the same six, and Venue log in',
      JSON.stringify(siteNav(HELP, 'help')) === JSON.stringify(['Play>/play', 'Game modes>/#modes', 'Pricing>/#offer', 'FAQs>/#faq', 'Help>/help', 'Contact>/#contact']) &&
      /<\/nav>\s*<a class="btn btn-ghost" href="\/app\/index\.html">Venue log in<\/a>/.test(HELP), siteNav(HELP, 'help'));

print('');
print(fails ? (fails + ' of ' + ran + ' checks FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
