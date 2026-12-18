/* "<- ALL GAMES" (Dean, 17 Dec 2026). At the Erica Hotel a host tapped "<- Play" in the trivia menu mid-game, read it as
   "carry on playing", and landed on the /app home screen. The way out of a game now says "All games" (title "Back to all
   games"), sits at the TOP of the trivia menu in the head beside Close (away from End game), and asks first while a game is
   on: trivia since Release 10, musical bingo from today. At setup and in the lobby it is the plain link it always was.

   The raffle, members and musical consoles have no menu: their link is the first thing in the header bar, and End game is
   at the far right of it (raffle and members) or down on the page (musical). The bingo console's own back button, the
   trivia builder and the purchase raffle page say "All games" too. Your account and Game settings still say "Play", and
   the home screen is still called Play.

   RUNS the real playLinkTap of trivia and musical, and their real wiring lines, against a fake document built from the
   shipped markup. Run from the repo root:  jsc tools/test-all-games-link-17dec.js
*/
var TR = readFile('venueplay/app/trivia/host.html');
var MU = readFile('venueplay/app/musical/host.html');
var RA = readFile('venueplay/app/raffle/host.html');
var ME = readFile('venueplay/app/members/host.html');
var IDX = readFile('venueplay/app/index.html');
var BLD = readFile('venueplay/app/trivia/builder.html');
var PR = readFile('venueplay/app/purchase-raffle/index.html');
var DH = readFile('venueplay/app/vp-drawhost.css');
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra !== undefined && !c ? '   -> ' + JSON.stringify(extra) : '')); if (!c) bad++; }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k) + '\n';
}
function between(src, a, b) { var i = src.indexOf(a); if (i < 0) return ''; var j = src.indexOf(b, i + a.length); return j < 0 ? '' : src.slice(i, j + b.length); }
/* every <a class="vp-navlink" ...>...</a> in a stretch of markup, with its text (tags and entities resolved) */
function links(html, cls) {
  var out = [], re = new RegExp('<a class="' + (cls || 'vp-navlink') + '"([^>]*)>([\\s\\S]*?)</a>', 'g'), m;
  while ((m = re.exec(html))) {
    var attrs = {}, am, are = /([a-z-]+)="([^"]*)"/g;
    while ((am = are.exec(m[1]))) attrs[am[1]] = am[2];
    out.push({ at: m.index, attrs: attrs, text: m[2].replace(/<[^>]+>/g, '').replace(/&#8592;|&larr;/g, '←').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim() });
  }
  return out;
}

/* A fake link and a fake document whose querySelector answers ONLY what the shipped markup really has. */
function FakeLink(href) { this.l = []; this.href = href; }
FakeLink.prototype.addEventListener = function (t, f) { if (t === 'click') this.l.push(f); };
FakeLink.prototype.getAttribute = function (a) { return a === 'href' ? this.href : null; };
FakeLink.prototype.tap = function () { var ev = { stopped: 0, preventDefault: function () { this.stopped++; } }; this.l.forEach(function (f) { f(ev); }); return ev; };
function docFor(answers) { return { querySelector: function (sel) { return answers[sel] || null; } }; }
/* the wiring line(s): run them as written against the fake document */
function wire(code, doc, fnName, fn) {
  return new Function('document', fnName, code)(doc, fn);
}
function runGuard(label, src, statusesAsk, statusesPlain, wording, wireCode, selector, link) {
  var body = lift(src, 'playLinkTap');
  show(label + ': playLinkTap is on the page', !!body);
  if (!body) return;
  statusesAsk.forEach(function (s) {
    [true, false].forEach(function (answer) {
      var G = { status: s }, asked = [], LOC = { href: '' }, closed = 0;
      var fn = new Function('G', 'vpAsk', 'closeMenu', 'location', body + 'return playLinkTap;')(G,
        function (m, o) { asked.push([m, o]); return { then: function (cb) { cb(answer); } }; }, function () { closed++; }, LOC);
      var lk = new FakeLink(link.attrs.href);
      var answers = {}; answers[selector] = lk;
      wire(wireCode, docFor(answers), 'playLinkTap', fn);
      var ev = lk.tap();
      if (answer) show(label + ', status ' + s + ': tapping "All games" stops the tap and asks "' + wording + '" (Leave / Stay); Leave goes to /app',
        ev.stopped === 1 && asked.length === 1 && asked[0][0].indexOf(wording) === 0 && /To finish it, use End game\./.test(asked[0][0]) && asked[0][1].yes === 'Leave' && asked[0][1].no === 'Stay' && LOC.href === '/app',
        [ev.stopped, asked, LOC.href]);
      else show(label + ', status ' + s + ': Stay keeps the host on the console', ev.stopped === 1 && asked.length === 1 && LOC.href === '', [ev.stopped, LOC.href]);
    });
  });
  statusesPlain.forEach(function (s) {
    var asked = 0, LOC = { href: '' };
    var fn = new Function('G', 'vpAsk', 'closeMenu', 'location', body + 'return playLinkTap;')({ status: s },
      function () { asked++; return { then: function () {} }; }, function () {}, LOC);
    var lk = new FakeLink(link.attrs.href);
    var answers = {}; answers[selector] = lk;
    wire(wireCode, docFor(answers), 'playLinkTap', fn);
    var ev = lk.tap();
    show(label + ', status ' + s + ': a plain link, no question (the browser follows it)', asked === 0 && ev.stopped === 0, [asked, ev.stopped]);
  });
}

print('1. the trivia menu: "All games" at the top, in the head beside Close, away from End game');
var menu = between(TR, '<div class="vp-menu hidden" id="hostMenu"', '\n</div>\n');
var head = between(menu, '<div class="vp-menu-head">', '</div>');
var mLinks = links(menu), hLinks = links(head);
show('the menu has exactly one way out, and it is in the menu head', mLinks.length === 1 && hLinks.length === 1, [mLinks.length, hLinks.length]);
show('it reads "← All games", title "Back to all games", and goes to /app', hLinks.length === 1 && hLinks[0].text === '← All games' && hLinks[0].attrs.title === 'Back to all games' && hLinks[0].attrs.href === '/app', hLinks[0]);
show('it sits beside Close (the two together at the right of the head)', /<span class="vp-menu-acts"><a class="vp-navlink"[^>]*>[^<]*<\/a><button type="button" class="btn ghost" id="menuClose">Close<\/button><\/span>/.test(head), head);
var endAt = menu.indexOf('id="toAdsBtn"');
show('it comes BEFORE End game in the menu, and nothing links out after End game', mLinks.length === 1 && endAt > 0 && mLinks[0].at < endAt && links(menu.slice(endAt)).length === 0, [mLinks.length && mLinks[0].at, endAt]);
show('the menu head lays out its buttons in a row, and the link is a 44px target, not the old 52px full-width block',
  /#hostMenu \.vp-menu-acts\{display:flex;align-items:center;gap:8px\}/.test(TR) && /#hostMenu \.vp-navlink\.vp-navlink\{display:inline-flex;align-items:center;justify-content:center;min-height:44px;/.test(TR));
show('no "← Play" is left anywhere on the trivia console', links(TR).every(function (l) { return !/Play$/.test(l.text); }) && TR.indexOf('title="Back to Play"') < 0);
show('the menu button says what is in the menu', /id="menuBtn"[^>]*aria-label="Menu: all games, settings, end game"/.test(TR));

print('\n2. trivia asks before leaving a quiz that is on (Release 10), at the new place');
var trWire = between(TR, '    var pl=document.querySelector("#hostMenu .vp-navlink");', 'playLinkTap(e, pl); });');
show('the wiring line is on the page', !!trWire);
runGuard('trivia', TR, ['question', 'reveal', 'ready', 'ended', 'roundboard', 'handin'], ['setup', 'lobby'], 'Leave the quiz for all games?', trWire, '#hostMenu .vp-navlink', hLinks[0] || { attrs: { href: '/app' } });

print('\n3. musical bingo: "All games" first in the header, and the same question while a game is running');
var muBar = between(MU, '<div class="bar">', '<h1 class="tag">');
var muLinks = links(muBar);
show('musical: one way out, the first thing in the header bar', muLinks.length === 1 && /^\s*<a class="vp-navlink"/.test(muBar.slice('<div class="bar">'.length)), muLinks.length);
show('musical: it reads "← All games", title "Back to all games", and goes to /app', muLinks.length === 1 && muLinks[0].text === '← All games' && muLinks[0].attrs.title === 'Back to all games' && muLinks[0].attrs.href === '/app', muLinks[0]);
show('musical: End game is not in the header beside it', muBar.indexOf('End game') < 0);
var muWire = between(MU, '(function(){ var pl=document.querySelector(".bar>.vp-navlink");', '})();');
show('musical: the wiring is on the page and runs after the link exists (bottom script)', !!muWire && MU.indexOf(muWire) > MU.indexOf('<script>\n'));
runGuard('musical', MU, ['running'], ['setup', 'lobby'], 'Leave the game for all games?', muWire, '.bar>.vp-navlink', muLinks[0] || { attrs: { href: '/app' } });
show('musical: the question names End game as the way to finish and Leave / Stay as the answers, word for word',
  MU.indexOf('vpAsk("Leave the game for all games?\\n\\nThe game is still on. To finish it, use End game.", { yes:"Leave", no:"Stay" })') > 0);

print('\n4. raffle and members draw: "All games" in the header, End game far from it');
[['raffle', RA], ['members', ME]].forEach(function (p) {
  var bar = between(p[1], '<div class="bar">', '<h1 class="tag">'), ls = links(bar);
  show(p[0] + ': one way out, reading "← All games" (the arrow alone on a phone), title and aria-label "Back to all games"',
    ls.length === 1 && ls[0].text === '← All games' && ls[0].attrs.title === 'Back to all games' && ls[0].attrs['aria-label'] === 'Back to all games' && /&#8592;<span class="pl">&nbsp;All games<\/span>/.test(bar), ls[0]);
});
var oLink = /\.bar>\.vp-navlink\{order:(\d+)\}/.exec(DH), oEnd = /\.bar>#toAdsBtn\{order:(\d+);margin-left:auto\}/.exec(DH);
show('the shared draw header puts the link first and End game last, pushed to the far right', !!oLink && !!oEnd && +oLink[1] < +oEnd[1], [oLink && oLink[1], oEnd && oEnd[1]]);

print('\n5. the other ways back from a game say "All games"; the home screen and account pages keep "Play"');
var gb = /<button class="vp-navlink" type="button" id="gamesBack"[^>]*title="([^"]*)">([^<]*)<\/button>/.exec(IDX);
show('bingo console: its own back button reads "← All games", title "Back to all games"', !!gb && gb[1] === 'Back to all games' && gb[2] === '&#8592; All games', gb && gb.slice(1));
/* since 18 Dec 2026 (live games audit F1) through gamesBackTap, which asks first while a game runs: tools/test-games-audit-18dec.js runs it */
show('bingo console: that button goes to the game picker (the home screen)', /\$\("gamesBack"\)\.addEventListener\("click", gamesBackTap\);/.test(IDX) && /var go=function\(\)\{ _hostPicked=false; showGameSelect\(\); \};/.test(IDX));
show('the home screen is still named Play', /\$\("headerTag"\)\.textContent="Play";/.test(IDX));
var bl = links(BLD, 'back');
show('trivia builder: "← All games" to /app/', bl.length === 1 && bl[0].text === '← All games' && bl[0].attrs.href === '/app/' && bl[0].attrs.title === 'Back to all games', bl);
var pl = links(PR, 'navlink');
show('purchase raffle: "← All games" to /app', pl.length === 1 && pl[0].text === '← All games' && pl[0].attrs.href === '/app' && pl[0].attrs.title === 'Back to all games', pl);
show('no game page has a "← Play" link or a "Back to Play" title left in its markup', [TR, MU, RA, ME, IDX, BLD, PR].every(function (s) {
  return ['vp-navlink', 'navlink', 'back'].every(function (c) { return links(s, c).every(function (l) { return !/Play$/.test(l.text); }); }) && s.indexOf('title="Back to Play"') < 0;
}));

if (bad) { print('\n' + (ran - bad) + ' of ' + ran + ' checks pass'); throw new Error(bad + ' check(s) failed'); }
print('\nALL ' + ran + ' CHECKS PASSED');
