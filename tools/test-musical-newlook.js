/* MUSICAL BINGO, THE NEW LOOK: THE RULES UNDER IT (Dean, 3 Nov 2026; built 4 Nov 2026 for the 5 Nov gate).

   RUNS the shipped code, lifted out of the pages and the game Worker, with small stubs:

     1. the wall's one sentence for the pattern and the prize: "One line across wins: meat tray" as the host typed it (row 767, 20 Dec 2026: no "a" or "an" any more),
        "a" or "an" unless the prize already starts with one (or a number, or a dollar sign), the pattern alone
        while no prize is set; and the five patterns' short names
     2. the wall's played strip: the last five, the current one outlined, "+N" for the rest, a dashed "Song N" slot
        while a song is held back, the song number bottom left, and the held song never named
     3. the phone card never hyphenates (Dean, 10 Nov 2026; the 9 Nov one-hyphen rule is gone): see tools/test-musical-card-10nov.js
     4. the phone's pattern by its own marks (the faint claim) and the lines "Highlight my lines" outlines: the
        finished rows solid, the closest ones still needed dashed, as many as the pattern needs
     5. the venue's ad on the phone (/app/vp-phonead.js): only picture slides with a plain https address, in date,
        eight at most; nothing at all when there are none
     6. the game Worker's /join/info: the venue's slides ONLY for a phone that asks (ad:1), so bingo's and trivia's
        answers are exactly what they were; pictures only, https only; kept 30 s per venue and never re-read on
        fresh:1; a failed read is no slides, never a failed join; the cached answer gets them too

     7. MUSICAL BINGO IS NOT BINGO ON THE PLAYER'S CARD (Dean, 5 Nov 2026: "Musical bingo can't say bingo on the
        customers card"): no customer-visible words on app/musical/play.html (its markup, and every sentence its
        script can write: notes, toasts, the claim, the after screens, aria labels, titles) say "bingo", except the
        game's own name "musical bingo". tools/musical-newlook-in-chrome.test.py reads the painted phone too.

   Run: jsc tools/test-musical-newlook.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + saw : '')); } }
function lift(text, name, label, isAsync) {
  var i = text.indexOf((isAsync ? 'async function ' : 'function ') + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + label + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}
var SCREEN = readFile('venueplay/app/musical/screen.html');
var PLAY = readFile('venueplay/app/musical/play.html');
var AD = readFile('venueplay/app/vp-phonead.js');
var GAME = readFile('venueplay-backend/worker/venueplay-game.js');

(async function () {
/* ======================================================================================= 1 */
print('\n== 1. the wall\'s one sentence: "One line across wins: meat tray" (row 767) ==');
(function () {
  var PATTERN_NAMES = { one: 'One line across', two: 'Two lines across', corners: 'Four corners', full: 'Full house' };
  var src = SCREEN.slice(SCREEN.indexOf('var PATTERN_SHORT='), SCREEN.indexOf('var PATTERN_SHORT=') + 200).split('\n')[0];
  var wl = new Function('PATTERN_NAMES', src + '\n' + lift(SCREEN, 'winsLine', 'musical/screen.html') + lift(SCREEN, 'shownPrize', 'musical/screen.html') + 'return winsLine;')(PATTERN_NAMES);   // winsLine asks shownPrize (row 1141, main 1147)
  show('one line and a meat tray: "One line across wins: meat tray" (row 767)', wl('one', 'meat tray') === 'One line across wins: meat tray', wl('one', 'meat tray'));
  show('the prize as the host typed it: "One line across wins: Meat tray"', wl('one', 'Meat tray') === 'One line across wins: Meat tray', wl('one', 'Meat tray'));
  show('no "an" before a vowel (row 767): "Two lines across wins: esky"', wl('two', 'esky') === 'Two lines across wins: esky', wl('two', 'esky'));
  show('a prize that starts with "the": "Full house wins: the meat raffle"', wl('full', 'the meat raffle') === 'Full house wins: the meat raffle', wl('full', 'the meat raffle'));
  show('a number or a dollar prize: "Four corners wins: $50 bar tab", "One line across wins: 2 schooners"', wl('corners', '$50 bar tab') === 'Four corners wins: $50 bar tab' && wl('one', '2 schooners') === 'One line across wins: 2 schooners', [wl('corners', '$50 bar tab'), wl('one', '2 schooners')]);
  show('no prize set yet (or the console\'s "the prize"): the pattern alone, "One line across wins"', wl('one', '') === 'One line across wins' && wl('one', 'the prize') === 'One line across wins', [wl('one', ''), wl('one', 'the prize')]);
  show('it never says BINGO', !/bingo/i.test(['one', 'two', 'corners', 'full', 'odd'].map(function (p) { return wl(p, 'x'); }).join(' ')));
  /* The demo's songs live in the shared demo clock since 7 Nov 2026 (the wall and the phone read one list). */
  var CLK = readFile('venueplay/app/vp-demo-clock.js');
  var demo = SCREEN.slice(SCREEN.indexOf('function demoNight'), SCREEN.indexOf('function hideChrome')) + CLK.slice(CLK.indexOf('var MUSICAL={'), CLK.indexOf('window.VPDemoClock='));
  show('the sales-page and store demo carries no album covers: no artwork address in its songs (Dean, 4 Nov 2026)', demo.indexOf('mzstatic') < 0 && !/artworkUrl"?\s*:\s*"http/.test(demo) && /var SONGS = C\.SONGS;/.test(demo) && /SONGS:\[\{ title:"Never Gonna Give You Up", artist:"Rick Astley" \}/.test(demo));
  show('and the wall draws our logo tile in the art spot on the demo, never an image', /if\(VP_DEMO\) url="";   \/\* the demo draws our logo tile/.test(SCREEN) && /else \{ img\.removeAttribute\("src"\); img\.classList\.add\("hidden"\); logoShow\(false\); \}/.test(SCREEN));
  /* INBOX 392 item 2: the logo in the art spot when there is no cover, spin in then pulse, to the beat where the clip can be heard, never a layout change */
  show('no cover: our logo spins in once, then pulses (steady breath), and goes back to a cover when there is one', /function logoShow\(restart\)/.test(SCREEN) && /function logoHide\(\)/.test(SCREEN) && /\.mart\.vplogo\.spin \.mlogo\{animation:mLogoSpin \.95s/.test(SCREEN) && /\.mart\.vplogo\.pulse \.mlw\{animation:mLogoPulse 1\.6s/.test(SCREEN));
  show('the logo in the art square is big (76% of the square) and its spin-in starts at 80% size, so no frame of the song start shows a tiny word (Dean, 22 Nov 2026)', /\.mart \.mlw\{display:none;width:76%\}/.test(SCREEN) && /@keyframes mLogoSpin\{0%\{transform:perspective\(60cqw\) rotateY\(-360deg\) scale\(\.8\);opacity:0\}40%\{opacity:1\}/.test(SCREEN));
  show('the beat comes from an analyser tapped off the clip BEFORE the boost, sending nothing on, and falls back to the steady pulse', /_srcNode\.connect\(an\); _beatAn=an;/.test(SCREEN) && !/an\.connect\(/.test(SCREEN) && /function beatFeed\(level\)/.test(SCREEN) && /window\.VP_TV_BEAT=\{ feed:beatFeed \}/.test(SCREEN));
  show('the logo animates transform and glow only (never width, height, top or left), so the layout cannot move', (function () { var css = SCREEN.slice(SCREEN.indexOf('.mart.vplogo.spin'), SCREEN.indexOf('.mcol{')); return css.indexOf('@keyframes mLogoSpin') > 0 && !/@keyframes mLogo(Spin|Pulse)\{[^}]*(width|height|top|left|margin)/.test(css.replace(/\}\}/g, '}}')); })());
  show('reduced motion: no spin, no pulse, no beat swell, and the beat loop checks it live', /prefers-reduced-motion:reduce\)\{\.mart\.vplogo\.spin \.mlogo,\.mart\.vplogo\.pulse \.mlw\{animation:none\}\.mart\.vplogo\.beaty \.mlw\{transform:none;filter:none\}\}/.test(SCREEN) && /if\(!_beatAn \|\| calm\(\) \|\| document\.hidden\) return;/.test(SCREEN));
  show('the phone has no now-playing view and no cover to replace (nothing there to change)', !/tvArtBox|nowart/.test(readFile('venueplay/app/musical/play.html')));
  show('the wall writes it into its sentence line every time the pattern or prize is drawn', /\$\("tvWins"\)\.textContent=winsLine\(state\.pattern, state\.prize\);/.test(SCREEN));
})();

/* ======================================================================================= 2 */
print('\n== 2. the played strip: newest first, up to sixteen in two rows, no "+N", no dashed slot for the song still held back ==');
(function () {
  function el(id) { var c = {}; return { id: id, textContent: '', children: [], _imgs: 0, set innerHTML(v) { this.children = []; }, appendChild: function (k) { this.children.push(k); },
    insertBefore: function (k) { this._imgs++; }, classList: { toggle: function (x, on) { if (on) c[x] = 1; else delete c[x]; }, contains: function (x) { return !!c[x]; } } }; }
  var E = {}; function $(id) { return E[id] || (E[id] = el(id)); }
  var document = { createElement: function (t) { var e = el(t); e.className = ''; return e; } };
  var src = SCREEN.slice(SCREEN.indexOf('  var TV_BOARD_MAX='), SCREEN.indexOf('  function renderRun(){'));
  var api = new Function('$', 'document', 'S', 'var state=S.state, _pendingSong=null;\n' + src + '\nreturn { draw: function(p){ _pendingSong=p; renderBoard(); }, art: noteArt };')($, document, { state: (state = { played: [] }) });
  var state;
  var songs = []; for (var i = 1; i <= 14; i++) songs.push('Song ' + i + ' title');
  api.art('Song 14 title', 'https://is1-ssl.mzstatic.com/a.jpg'); api.art('Song 13 title', 'javascript:alert(1)');
  state.played = songs.slice(); api.draw(null);
  var tiles = $('tvBoard').children;
  show('fourteen played: all fourteen on the strip, NEWEST FIRST (main 1185, 7 Dec 2026)', tiles.length === 14 && tiles[0].textContent === 'Song 14 title' && tiles[13].textContent === 'Song 1 title', tiles.map(function (t) { return t.textContent; }).join('|'));
  show('the current song is the one outlined (class "new"), first on the strip', tiles[0].className === 'ptok new' && tiles[1].className === 'ptok' && tiles.filter(function (t) { return /new/.test(t.className); }).length === 1);
  show('no "+9" chip: the only count on the wall is the one bottom left (Dean, 6 Nov 13:10)', $('tvBoardMore').classList.contains('hidden') && $('tvBoardMore').textContent === '');
  show('"14 songs played" bottom left (6 Nov: it said "Song 14", which read as the dashed "Song 15" twice)', $('tvSongNo').textContent === '14 songs played');
  show('artwork on a tile only from the library\'s https or this site, never another kind of address', tiles[0]._imgs === 1 && tiles[1]._imgs === 0);
  show('no dashed slot while nothing is held back', $('tvBoardNext').classList.contains('hidden'));
  state.played = songs.concat(['Mystery']); api.draw({ title: 'Mystery' });
  tiles = $('tvBoard').children;
  show('song 15 held back: the fourteen played, newest first, and no dashed slot (Dean, 11 Nov 2026)', tiles.length === 14 && tiles[0].textContent === 'Song 14 title' && $('tvBoardNext').classList.contains('hidden'), [tiles.length, $('tvBoardNext').textContent]);
  show('while held, no tile is outlined as current, and the song is not named on the strip', tiles.every(function (t) { return t.className === 'ptok' && t.textContent !== 'Mystery'; }));
  show('and the left says 14 songs played (the held one is not counted yet), and no other number', $('tvSongNo').textContent === '14 songs played' && $('tvBoardMore').classList.contains('hidden'), [$('tvSongNo').textContent, $('tvBoardMore').textContent]);
  /* THE NIGHT DEAN PHOTOGRAPHED (main 1185, real night 6 Dec 2026: "23 songs played" over three tiles). 5, 12 and 30 played. */
  [5, 12, 30].forEach(function (n) {
    var pl = []; for (var k = 1; k <= n; k++) pl.push('Night song ' + k);
    state.played = pl; api.draw(null);
    var tt = $('tvBoard').children, want = Math.min(n, 16), names = tt.map(function (t) { return t.textContent; });
    var exp = []; for (var q = n; q > n - want; q--) exp.push('Night song ' + q);
    show(n + ' played: ' + want + ' tiles drawn (all of them up to sixteen), newest first, oldest last', tt.length === want && names.join('|') === exp.join('|'), names.join('|'));
    show(n + ' played: the newest (song ' + n + ') is the one outlined, and only it', tt[0].className === 'ptok new' && tt.slice(1).every(function (t) { return t.className === 'ptok'; }));
    show(n + ' played: "' + n + ' songs played" bottom left, the whole count (not the tiles shown)', $('tvSongNo').textContent === n + ' songs played', $('tvSongNo').textContent);
  });
  /* 8 Dec 2026 (prove row was BLIND): since the strip grew to sixteen (main 1185) the held-back case above has only
     fourteen played, so it never fills the strip and a strip one short while a song is held went unseen. Twenty played,
     the twenty-first held: still all sixteen tiles, songs 20 down to 5. */
  var pl20 = []; for (var h = 1; h <= 20; h++) pl20.push('Held night ' + h);
  state.played = pl20.concat(['Held mystery']); api.draw({ title: 'Held mystery' });
  var th = $('tvBoard').children;
  show('a song held back on a full strip: still sixteen tiles (no gap where the dashed slot was), newest first', th.length === 16 && th[0].textContent === 'Held night 20' && th[15].textContent === 'Held night 5', th.map(function (t) { return t.textContent; }).join('|'));
  show('TV_BOARD_MAX is sixteen: two rows of up to eight (main 1185)', /  var TV_BOARD_MAX=16;/.test(SCREEN));
  /* AT LEAST EIGHT FIT, AT 1920 AND 1280 ALIKE: every size is cqw of the safe box, so one sum holds at both. */
  (function () {
    function rule(sel) { var i = SCREEN.lastIndexOf(sel + '{');   /* the LAST rule: the new wall's, after the old pieces */ return i < 0 ? '' : SCREEN.slice(i, SCREEN.indexOf('}', i)); }
    function num(r, prop) { var m = r.match(new RegExp('(?:^|[;{])' + prop + ':(-?[\\d.]+)cqw')); return m ? parseFloat(m[1]) : NaN; }
    var ms = rule('.mstrip'), pb = rule('#tvRun .pboard'), pt = rule('#tvRun .ptok');
    var left = parseFloat((ms.match(/left:calc\(([\d.]+)cqw\)/) || [0, NaN])[1]), right = num(ms, 'right'), top = num(ms, 'top'), h = num(ms, 'height');
    var rowW = 100 - left - right, tileMax = num(pt, 'max-width'), mr = num(pt, 'margin-right'), th = num(pt, 'height');
    var negR = parseFloat((pb.match(/margin:0 (-[\d.]+)cqw 0 0/) || [0, NaN])[1]);
    show('four of the widest tiles fit one row (max-width + margin, four times, within the row plus the pulled-back margin): at least 8 in two rows',
         4 * (tileMax + mr) <= rowW - negR + 1e-9 && -negR === mr, [rowW, tileMax, mr, negR]);
    show('two rows of tiles fit the strip\'s height, a third does not (so the third is what steps out)', 2 * th <= h && 3 * th > h, [th, h]);
    show('the strip wraps, hides overflow, and spaces two rows apart', /flex-wrap:wrap/.test(pb) && /overflow:hidden/.test(pb) && /align-content:space-between/.test(pb), pb);
    show('the strip keeps its top at 47cqw (the text column above keeps its room) and ends 2cqw inside the 56.25cqw safe box', top === 47 && top + h <= 56.25 - 2, [top, h]);
    show('titles stay 2.2cqw (trivia\'s smallest answer), one line, never "..."', num(pt, 'font-size') >= 2.2 && /white-space:nowrap/.test(pt) && /text-overflow:clip/.test(pt), pt.slice(0, 120));
  })();
  /* FITSTRIP RUN ON A MODEL OF THE PAINTED STRIP (musical-newlook-in-chrome, 7 Dec 2026: "Never Gonna Give You Up" stepped
     to 77.3%, under the 80% floor; "Don't Dream It's Over" faded while its row had room spare). The shipped fitStrip runs
     against tiles sized from the CSS (cqw at 1920 and 1280): a tile is its border, padding, cover and gap plus its title at
     0.47em a character (Hanken Grotesk 800 measured on the 7 Dec pictures: 0.43 to 0.54), capped by its max-width; the row
     wraps the way flex-wrap does (a tile's width plus its margin past the row's width starts a new row). */
  (function () {
    function rule(sel) { var i = SCREEN.lastIndexOf(sel + '{'); return i < 0 ? '' : SCREEN.slice(i, SCREEN.indexOf('}', i)); }
    function num(r, prop) { var m = r.match(new RegExp('(?:^|[;{\\s])' + prop + ':(-?[\\d.]+)cqw')); return m ? parseFloat(m[1]) : NaN; }
    var ms = rule('.mstrip'), pb = rule('#tvRun .pboard'), pt = rule('#tvRun .ptok'), im = rule('#tvRun .ptok img');
    var pad = (pt.match(/padding:0 ([\d.]+)cqw 0 ([\d.]+)cqw/) || [0, NaN, NaN]);
    var C = { rowW: 100 - parseFloat((ms.match(/left:calc\(([\d.]+)cqw\)/) || [0, NaN])[1]) - num(ms, 'right'), negR: -parseFloat((pb.match(/margin:0 (-[\d.]+)cqw 0 0/) || [0, NaN])[1]),
      h: num(ms, 'height'), th: num(pt, 'height'), max: num(pt, 'max-width'), mr: num(pt, 'margin-right'), fs: num(pt, 'font-size'),
      bd: parseFloat((pt.match(/border:([\d.]+)cqw solid/) || [0, NaN])[1]), padR: parseFloat(pad[1]), padL: parseFloat(pad[2]), img: num(im, 'width') + num(im, 'margin-right') };
    var parsed = Object.keys(C).every(function (k) { return isFinite(C[k]) && C[k] > 0; });
    show('the strip model reads every size from the CSS (row, tile, border, padding, cover, gap, title size)', parsed, JSON.stringify(C));
    var fitSrc = lift(SCREEN, 'fitStrip', 'screen.html');
    /* A SMALL REAL DOM FOR THE TILES (review of take 2, 7 Dec 2026: the old model's insertBefore did nothing, so it could
       not see a cut title's <span class="ptt"> left in place on a refit). Nodes keep their children; insertBefore, removeChild
       and appendChild move nodes the way the browser does; querySelector finds the .ptt child. A tile whose title sits in a
       .ptt span no longer shows the overflow (the span clips, min-width 0, overflow hidden): its scrollWidth is its
       clientWidth, exactly what Chrome does. */
    function node(type, cls) {
      var n = { nodeType: type, className: cls || '', childNodes: [], parentNode: null };
      Object.defineProperty(n, 'firstChild', { get: function () { return n.childNodes[0] || null; } });
      Object.defineProperty(n, 'lastChild', { get: function () { return n.childNodes[n.childNodes.length - 1] || null; } });
      n.removeChild = function (k) { var i = n.childNodes.indexOf(k); if (i < 0) throw new Error('removeChild: not a child'); n.childNodes.splice(i, 1); k.parentNode = null; return k; };
      n.insertBefore = function (k, ref) { if (k.parentNode) k.parentNode.removeChild(k); var i = ref ? n.childNodes.indexOf(ref) : n.childNodes.length; if (i < 0) throw new Error('insertBefore: ref not a child'); n.childNodes.splice(i, 0, k); k.parentNode = n; return k; };
      n.appendChild = function (k) { return n.insertBefore(k, null); };
      n.querySelector = function (sel) { if (sel !== '.ptt') throw new Error('model querySelector: only .ptt'); var f = null; (function walk(x) { x.childNodes.forEach(function (c) { if (!f && c.className === 'ptt') f = c; if (!f) walk(c); }); })(n); return f; };
      return n;
    }
    function run(S, titles, opts) {   /* S = px per cqw (17.28 at 1920, 11.52 at 1280). opts.S2: the wall is resized to it and
                                         fitted again; opts.refits: fitted again N more times as it is (the #tvRun observer, play on,
                                         carry-on); opts.prepend: a new song put first and fitted again over the fitted tiles;
                                         opts.shift: the strip's real box is this many px narrower than its rounded clientWidth */
      opts = opts || {};
      var base = C.fs * S, chrome = (2 * C.bd + C.padL + C.padR + C.img) * S;
      function tile(tt) {
        var cls = {}, name = typeof tt === 'string' ? tt : tt.t, tw = typeof tt === 'string' ? null : tt.w;
        var t = node(1, 'ptok'); t.title = name; t.style = { display: '', fontSize: '', maxWidth: '' };
        var tx = node(3); tx.text = name; t.appendChild(tx);
        t.classList = { add: function (x) { cls[x] = 1; }, remove: function (x) { delete cls[x]; }, contains: function (x) { return !!cls[x]; } };
        t.font = function () { return t.style.fontSize ? parseFloat(t.style.fontSize) : base; };
        t.natural = function () { return chrome + (tw === null ? name.length * 0.47 * t.font() : tw * t.font() / base); };
        t.width = function () { return Math.min(t.natural(), t.style.maxWidth ? parseFloat(t.style.maxWidth) : C.max * S); };
        t.wrapped = function () { return !!t.querySelector('.ptt'); };
        t.text = function () { var s = ''; (function walk(x) { x.childNodes.forEach(function (c) { if (c.nodeType === 3) s += c.text; else walk(c); }); })(t); return s; };
        t.whole = function () { return t.natural() <= t.width() + 1; };   /* the title's own width fits its tile (span or not) */
        Object.defineProperty(t, 'clientWidth', { get: function () { return t.width() - 2 * C.bd * S; } });
        Object.defineProperty(t, 'scrollWidth', { get: function () { return t.wrapped() ? t.clientWidth : Math.max(t.natural(), t.width()) - 2 * C.bd * S; } });
        t.getBoundingClientRect = function () { layout(); return { top: t.row * 60, width: t.width() }; };
        return t;
      }
      var tiles = titles.map(tile);
      var bw = (C.rowW + C.negR) * S;
      var fit = new Function('getComputedStyle', 'document', fitSrc + '\nreturn fitStrip;');
      var b = { clientWidth: Math.floor(bw), querySelectorAll: function () { return tiles; } };
      function real() { return opts.shift ? b.clientWidth - opts.shift : bw; }
      function layout() { var row = 0, x = 0, any = false, W = real(); tiles.forEach(function (t) { if (t.style.display === 'none') { t.row = -1; return; } var w = t.width() + C.mr * S; if (any && x + w > W + 0.01) { row++; x = 0; } t.row = row; t.x = x; t.end = x + w; x += w; any = true; }); return row + 1; }
      Object.defineProperty(b, 'scrollHeight', { get: function () { var r = layout(); return (r * C.th + (r - 1) * 0.45) * S; } });
      Object.defineProperty(b, 'clientHeight', { get: function () { return C.h * S; } });
      var gcs = function (t) { return { fontSize: t.font() + 'px', marginRight: (C.mr * S) + 'px' }; };
      var doc = { createElement: function () { return node(1); } };
      layout(); var before = tiles.map(function (t) { return t.row; });
      fit(gcs, doc)(b);
      if (opts.S2) { S = opts.S2; base = C.fs * S; chrome = (2 * C.bd + C.padL + C.padR + C.img) * S; bw = (C.rowW + C.negR) * S; b.clientWidth = Math.floor(bw); layout(); before = tiles.map(function (t) { return t.row; }); fit(gcs, doc)(b); }
      if (opts.prepend) { tiles.unshift(tile(opts.prepend)); fit(gcs, doc)(b); }
      var sigs = [];
      for (var k = 0; k < (opts.refits || 0); k++) { layout(); sigs.push(SIG({ tiles: tiles })); fit(gcs, doc)(b); }
      layout();
      return { base: base, tiles: tiles, before: before, bw: Math.floor(bw), cw: b.clientWidth, sigs: sigs };
    }
    /* what the wall shows, tile by tile: shown or not, size, width, cut, row, and the title's text and its span */
    function SIG(r) { return r.tiles.map(function (t) { return [t.style.display, t.style.fontSize, t.style.maxWidth, t.classList.contains('cut'), t.row, t.text(), t.childNodes.map(function (c) { return c.nodeType === 3 ? '#' : c.className + '(' + c.childNodes.length + ')'; }).join('+')].join('/'); }).join('|'); }
    var LONG4 = ['Never Gonna Give You Up', 'You Make My Dreams Come True', 'Total Eclipse of the Heart', 'Don\'t Dream It\'s Over', 'Africa', 'Toxic', 'Hello', 'Wonderwall', 'Mr. Blue Sky', 'Africa 2', 'Hey Ya', 'Yellow'];
    var DEAN30 = ['Hotel California', 'Uptown Funk', 'Blinding Lights', 'Don\'t Dream It\'s Over', 'Come On Eileen', 'Mr. Blue Sky', 'Never Tear Us Apart', 'You\'re the Voice', 'Africa', 'Toxic', 'Hello', 'Yellow', 'Hey Ya', 'Wonderwall', 'Zombie', 'Creep'];
    var SPARE = ['Never Gonna Give You Up', 'Fame', 'Toxic', 'Hello', 'Hey Ya', 'You Make My Dreams Come True', 'Creep', 'Yellow', 'Zombie', 'Wonderwall', 'Mr. Blue Sky', 'Africa'];
    show('the model titles are the lengths the rule is about: a 23-character and a 28-character title', LONG4[0].length === 23 && LONG4[1].length === 28, [LONG4[0].length, LONG4[1].length]);
    [[17.28, '1920x1080'], [11.52, '1280x720']].forEach(function (sz) {
      var S = sz[0], tag = sz[1];
      function shown(r) { return r.tiles.filter(function (t) { return t.style.display !== 'none'; }); }
      function okFit(t) { return t.scrollWidth <= t.clientWidth + 1 || t.classList.contains('cut'); }
      function rowsWithin(r) { var sums = {}; shown(r).forEach(function (t) { sums[t.row] = (sums[t.row] || 0) + t.width() + C.mr * S; }); return Object.keys(sums).every(function (k) { return sums[k] <= r.bw + 0.01; }) && Object.keys(sums).length <= 2; }
      var a = run(S, LONG4), t23 = a.tiles[0], t28 = a.tiles[1];
      show(tag + ' four long titles in one row (no room spare): the 23- and 28-character titles step down to 80% and NO further (77.3% was the fault), then fade',
           t23.font() >= 0.8 * a.base - 1e-6 && t28.font() >= 0.8 * a.base - 1e-6 && t23.font() <= 0.81 * a.base && t28.font() <= 0.81 * a.base && t23.classList.contains('cut') && t28.classList.contains('cut'),
           [t23.font() / a.base, t28.font() / a.base, t23.classList.contains('cut'), t28.classList.contains('cut')]);
      show(tag + ' four long titles: every title between 80% and full size, each whole in its tile or faded at its right edge',
           a.tiles.every(function (t) { return t.font() >= 0.8 * a.base - 1e-6 && t.font() <= a.base + 1e-6 && okFit(t); }), a.tiles.map(function (t) { return t.title + ' ' + (t.font() / a.base).toFixed(3) + (t.classList.contains('cut') ? ' cut' : ''); }).join('|'));
      show(tag + ' four long titles: still at least 8 tiles shown, in two rows, none past the row, newest first kept',
           shown(a).length >= 8 && rowsWithin(a) && a.tiles[0].style.display !== 'none', [shown(a).length, a.tiles.map(function (t) { return t.row; }).join(',')]);
      var d = run(S, DEAN30), dd = d.tiles[3];
      show(tag + ' Dean\'s 30 played: "Don\'t Dream It\'s Over" takes its row\'s spare room and shows WHOLE (it faded to "Ove" on 7 Dec), at 80% or more',
           !dd.classList.contains('cut') && dd.scrollWidth <= dd.clientWidth + 1 && dd.font() >= 0.8 * d.base - 1e-6 && parseFloat(dd.style.maxWidth) > C.max * S, [dd.style.maxWidth, (dd.font() / d.base).toFixed(3), dd.classList.contains('cut')]);
      show(tag + ' Dean\'s 30 played: 8 tiles shown, the rows the quarter rule made are unchanged, none past the row',
           shown(d).length >= 8 && d.tiles.every(function (t, i) { return t.style.display === 'none' || t.row === d.before[i]; }) && rowsWithin(d), [shown(d).length, d.before.join(','), d.tiles.map(function (t) { return t.row; }).join(',')]);
      var o = run(S === 17.28 ? 11.52 : 17.28, SPARE, { S2: S }), f = run(S, SPARE), sig = SIG;
      show(tag + ' the wall resized to ' + tag + ' (or the fonts landing) and fitted again comes out exactly as a fresh fit: nothing left over from the last size', sig(o) === sig(f), sig(o) + '  vs  ' + sig(f));
      var two = run(S, ['Never Gonna Give You Up', 'You Make My Dreams Come True', 'Toxic', 'Fame', 'Hey Ya', 'Total Eclipse of the Heart', 'Creep', 'Yellow', 'Zombie']), g0 = parseFloat(two.tiles[0].style.maxWidth) - C.max * S, g1 = parseFloat(two.tiles[1].style.maxWidth) - C.max * S;
      show(tag + ' two long titles in one row, too little spare for both: the spare is SHARED (each grows by the same), neither takes it all, and both stay in their row',
           two.before[0] === 0 && two.before[1] === 0 && two.before[5] === 1 && g0 > 1 && g1 > 1 && Math.abs(g0 - g1) <= 1 && rowsWithin(two) && two.tiles.every(function (t, i) { return t.row === two.before[i]; }), [g0, g1, two.before.join(',')]);
      var s = run(S, SPARE);
      show(tag + ' a 23- and a 28-character title among short ones take the spare room and show whole at FULL size',
           [s.tiles[0], s.tiles[4]].every(function (t) { return !t.classList.contains('cut') && t.font() === s.base && t.scrollWidth <= t.clientWidth + 1; }), [s.tiles[0].style.maxWidth, s.tiles[4].style.maxWidth, s.tiles[0].row, s.tiles[4].row]);
      show(tag + ' and no tile moved row, at least 8 shown, every row within the strip',
           shown(s).length >= 8 && s.tiles.every(function (t, i) { return t.style.display === 'none' || t.row === s.before[i]; }) && rowsWithin(s), [shown(s).length, s.before.join(','), s.tiles.map(function (t) { return t.row; }).join(',')]);
      /* A REFIT OVER FITTED TILES (review of take 2, 7 Dec 2026): the #tvRun class observer refits right after renderRun has
         fitted (TV opened mid-game, play on after a claim, carry-on after a win), and a resize or the fonts landing refit
         again. Fitting the same tiles again, three times, must give exactly what one fit gave: a cut title still cut at 80%
         and faded, never back at full size chopped mid-letter. */
      function oneSpan(r) { return r.tiles.every(function (t) { var n = 0; (function walk(x) { x.childNodes.forEach(function (c) { if (c.className === 'ptt') n++; walk(c); }); })(t); return t.text() === t.title && n === (t.classList.contains('cut') ? 1 : 0); }); }
      var rf = run(S, LONG4, { refits: 3 }), r23 = rf.tiles[0], r28 = rf.tiles[1];
      show(tag + ' four long titles fitted, then fitted again 3 times (the observer, play on, carry-on): every fit gives exactly the first fit',
           rf.sigs.length === 3 && rf.sigs.every(function (x) { return x === rf.sigs[0]; }) && SIG(rf) === rf.sigs[0] && SIG(rf) === SIG(run(S, LONG4)), rf.sigs.concat([SIG(rf)]).join('  ##  '));
      show(tag + ' after 3 refits the 23- and 28-character titles are still at 80% (not back at full size) and still faded, in one .ptt each, text whole',
           [r23, r28].every(function (t) { return t.classList.contains('cut') && t.font() >= 0.8 * rf.base - 1e-6 && t.font() <= 0.81 * rf.base && t.wrapped(); }) && oneSpan(rf),
           [r23.font() / rf.base, r28.font() / rf.base, r23.classList.contains('cut'), r28.classList.contains('cut'), r23.childNodes.length]);
      var rd = run(S, DEAN30, { refits: 3 }), rdd = rd.tiles[3];
      show(tag + ' Dean\'s 30 played, fitted then refitted 3 times: the same each time, "Don\'t Dream It\'s Over" still whole, 8 shown, rows unchanged',
           rd.sigs.every(function (x) { return x === SIG(rd); }) && SIG(rd) === SIG(run(S, DEAN30)) && !rdd.classList.contains('cut') && rdd.whole() && shown(rd).length >= 8 && rd.tiles.every(function (t, i) { return t.style.display === 'none' || t.row === rd.before[i]; }) && oneSpan(rd), rd.sigs.concat([SIG(rd)]).join('  ##  '));
      var rs = run(S, SPARE, { refits: 3 });
      show(tag + ' a 23- and a 28-character title with room spare, refitted 3 times: still whole at full size, the same each time',
           rs.sigs.every(function (x) { return x === SIG(rs); }) && [rs.tiles[0], rs.tiles[4]].every(function (t) { return !t.classList.contains('cut') && t.font() === rs.base && t.whole(); }) && oneSpan(rs), rs.sigs.concat([SIG(rs)]).join('  ##  '));
      var NEWT = 'Total Eclipse of the Heart';
      var rp = run(S, LONG4, { prepend: NEWT, refits: 2 }), fp = run(S, [NEWT].concat(LONG4));
      show(tag + ' a new song put first and the strip fitted again over the fitted tiles: exactly a fresh fit of the new list (and again after 2 refits)',
           SIG(rp) === SIG(fp) && rp.sigs.every(function (x) { return x === SIG(fp); }) && oneSpan(rp), SIG(rp) + '  vs  ' + SIG(fp));
      /* THE 2 PX KEPT BACK (review of take 2, SHOULD 2). Chrome rounds the strip's clientWidth, so the real box can be up to
         half a pixel narrower than the number fitStrip reads; grown to the last pixel, a row then wraps its last tile into
         the next row. Here the real box is 0.4 px narrower and the long title's row has exactly its overflow + 1 px spare
         (and + 0.3 px): with the 2 px kept back the title still shows whole (or takes the one step down), the row ends at
         least 2 px inside the strip and no tile changes row. Without the 2 px: the row ends 1 px inside, or its last tile
         wraps. */
      /* WATER-FILLED SHARE (review of take 2, NIT 3): a long title that needs less than its share leaves the rest to the
         other long titles in its row, whichever order they sit in. Here the first needs 60 px, the second 5, the row has 40
         spare (38 after the 2 kept back): the second takes its 5, the first the other 33 (it was 19, and 14 px went unused). */
      (function () {
        var cw = Math.floor((C.rowW + C.negR) * S), cap = C.max * S, mr = C.mr * S, ch = (2 * C.bd + C.padL + C.padR + C.img) * S;
        var a = (cw - 2 * cap - 4 * mr - 40) / 2, sh = a - ch;
        var wf = run(S, [{ t: 'Big', w: cap + 60 - ch }, { t: 'Small', w: cap + 5 - ch }, { t: 's1', w: sh }, { t: 's2', w: sh }, 'Fame', 'Toxic'], {}), gb = parseFloat(wf.tiles[0].style.maxWidth) - cap, gs = parseFloat(wf.tiles[1].style.maxWidth) - cap;
        show(tag + ' two long titles, one needs less than its share: it takes what it needs and the other gets the rest of the spare (none left unused)',
             a <= cap && wf.before.join(',') === '0,0,0,0,1,1' && Math.abs(gs - 5) <= 0.02 && Math.abs(gb - 33) <= 0.02 && wf.tiles.every(function (t, i) { return t.row === wf.before[i]; }) && rowsWithin(wf), [gb.toFixed(2), gs.toFixed(2), a.toFixed(1), wf.before.join(',')]);
      })();
      [1, 0.3].forEach(function (dl) {
        var cw = Math.floor((C.rowW + C.negR) * S), cap = C.max * S, mr = C.mr * S, o = 10, ch = (2 * C.bd + C.padL + C.padR + C.img) * S;
        var a = (cw - cap - 4 * mr - o - dl) / 3, sh = a - ch;
        var rr = run(S, [{ t: 'Long title', w: cap + o - ch }, { t: 's1', w: sh }, { t: 's2', w: sh }, { t: 's3', w: sh }, 'Fame', 'Toxic', 'Hello'], { shift: 0.4 }), L = rr.tiles[0];
        var end0 = Math.max.apply(null, rr.tiles.filter(function (t) { return t.row === 0; }).map(function (t) { return t.end; }));
        show(tag + ' the 2 px kept back: spare = the title\'s overflow + ' + dl + ' px, the real box 0.4 px under clientWidth: the title whole (or one step down), the row ends >= 2 px inside, no tile changes row',
             a <= cap && rr.before.join(',') === '0,0,0,0,1,1,1' && !L.classList.contains('cut') && L.whole() && L.font() >= 0.95 * rr.base - 1e-6 && end0 <= rr.cw - 2 + 0.01 && rr.tiles.every(function (t, i) { return t.row === rr.before[i]; }),
             [a.toFixed(2), cap.toFixed(2), L.style.maxWidth, (L.font() / rr.base).toFixed(3), L.classList.contains('cut'), end0.toFixed(2), rr.cw, rr.before.join(','), rr.tiles.map(function (t) { return t.row; }).join(',')]);
      });
    });
  })();
  state.played = ['A']; api.draw(null);
  show('one song: no "+0" chip', $('tvBoardMore').classList.contains('hidden') && $('tvBoard').children.length === 1);
  state.played = []; api.draw(null);
  show('none yet: no song number', $('tvSongNo').textContent === '');
  state.played = ['A']; api.draw(null);
  show('one song: "1 song played", singular', $('tvSongNo').textContent === '1 song played');
})();

/* ======================================================================================= 3 */
print('\n== 2b. the phone\'s "Songs played" lists EVERY song, and the menu line counts them all (main 1185) ==');
(function () {
  function el(id) { return { id: id, textContent: '', innerHTML: '', disabled: false }; }
  var E = {}; function $(id) { return E[id] || (E[id] = el(id)); }
  function esc(x) { return String(x).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  var P = { played: [], cells: null };
  var api = new Function('$', 'esc', 'P', 'function myCardTitles(){ return {}; }\n' + lift(PLAY, 'paintPlayedSub', 'musical/play.html') + lift(PLAY, 'renderPlayedSheet', 'musical/play.html') +
    'return { sub: paintPlayedSub, sheet: renderPlayedSheet };')($, esc, P);
  [5, 12, 30, 60].forEach(function (n) {
    P.played = []; for (var k = 1; k <= n; k++) P.played.push('Night song ' + k);
    api.sub(); api.sheet();
    var rows = ($('sheetList').innerHTML.match(/class="srow/g) || []).length;
    show(n + ' played: the sheet lists all ' + n + ', newest first, and says "' + n + ' songs played"', rows === n && $('sheetList').innerHTML.indexOf('Night song ' + n + '<') < $('sheetList').innerHTML.indexOf('Night song 1<') && $('sheetTitle').textContent === n + ' songs played', [rows, $('sheetTitle').textContent]);
    show(n + ' played: the menu line says "' + n + ' played. Mark any you missed"', $('lastCalledSub').textContent === n + ' played. Mark any you missed', $('lastCalledSub').textContent);
  });
  /* the line is redrawn on every state and played message and when the menu opens, not only with the card */
  var st = PLAY.slice(PLAY.indexOf('    if(m.t==="state"){'), PLAY.indexOf('    else if(m.t==="started"){'));
  var pl = PLAY.slice(PLAY.indexOf('    else if(m.t==="played"){'), PLAY.indexOf('    else if(m.t==="claim_pending"){'));
  show('a "state" message redraws the menu count (a phone with no card, or one that came back, is never stale)', /P\.played=m\.played\|\|\[\];[^\n]*\n\s*paintPlayedSub\(\);/.test(st), st.slice(0, 200));
  show('a "played" message redraws it before anything that can return early', /P\.played=m\.played\|\|P\.played;[^\n]*\n\s*paintPlayedSub\(\);/.test(pl), pl.slice(0, 200));
  show('opening the menu redraws it', /menuBtn\.addEventListener\("click", function\(e\)\{ e\.stopPropagation\(\); helpFirst\(\); paintPlayedSub\(\);/.test(PLAY));
  show('the card redraw still does it, through the one function (no second copy of the words)', /paintPlayedSub\(\);/.test(lift(PLAY, 'renderCard', 'musical/play.html')) && (PLAY.match(/played\. Mark any you missed/g) || []).length === 2);
  /* THE SNAPSHOT CARRIES EVERY SONG PLAYED: no limit on either read of vp_music_plays (the reconnect snapshot and /player/card) */
  var reads = GAME.match(/sbGet\(env, 'vp_music_plays',\s*'game_id=eq\.' \+ enc\([^)]*\) \+ '&played_at=not\.is\.null&select=song_id,seq&order=seq\.asc'\)/g) || [];
  /* the two reads must match EXACTLY, ending at order=seq.asc: a limit or a range added to either one breaks the match */
  var anyCap = /played_songs: played\.(slice|splice)\(/.test(GAME) || /const played = plays\.slice\(/.test(GAME);
  show('the game Worker reads every song played, in order, with no limit (snapshot and card): no cap behind the phone\'s list', reads.length === 2 && !anyCap && /played_songs: played, played_count: played\.length/.test(GAME) && /pattern: mg\[0\]\.pattern, played_songs: played,/.test(GAME), [reads.length, anyCap]);
  /* and the host sends its whole list every time, not a tail */
  var HOSTP = readFile('venueplay/app/musical/host.html');
  show('the host sends its WHOLE played list on every played and state message (no tail)', /function playedArray\(\)\{ return G\.playedOrder\.map\(function\(p\)\{ return p\.title; \}\); \}/.test(HOSTP));
})();

print('\n== 3. the phone card: NO hyphen, ever (Dean, 10 Nov 2026 sign-off; supersedes the 9 Nov one-hyphen rule) ==');
(function () {
  var flat = PLAY.replace(/\s+/g, ' ').replace(/; /g, ';');
  show('no soft-hyphen helper is left in the phone (softBreak, withSoftBreak)', PLAY.indexOf('function softBreak(') < 0 && PLAY.indexOf('function withSoftBreak(') < 0);
  show('the tile says hyphens:none', /#vCard \.cc\{[^}]*hyphens:none;-webkit-hyphens:none\}/.test(flat));
  show('the card is built from the plain titles (cardTitle), never a hyphenated copy', PLAY.indexOf('ct.textContent=cardTitle(titles[i]);') > 0);
  // REPINNED 12 Nov 2026 (Dean via main INBOX 337, 12 Nov): the fitter is per square now; was "one size, 15px floor"
  show('the details (each square its own size, never wider than the screen, brackets dropped) are in tools/test-musical-card-10nov.js', readFile('tools/test-musical-card-10nov.js').indexOf('the fitter: per square (INBOX 337)') > 0);
})();

/* ======================================================================================= 4 */
print('\n== 4. the pattern by the player\'s marks: the faint claim, and the lines it outlines ==');
(function () {
  var mk = function (pattern, marks) {
    var P = { cells: new Array(25), pattern: pattern, daubs: {} }; marks.forEach(function (i) { P.daubs[i] = true; });
    return new Function('P', lift(PLAY, 'rowMarks', 'musical/play.html') + lift(PLAY, 'markedPattern', 'musical/play.html') + lift(PLAY, 'lineRows', 'musical/play.html') + 'return { done: markedPattern(), rows: lineRows() };')(P);
  };
  var row2 = [10, 11, 13, 14];
  show('one line: the middle row marked (with the free centre) makes the pattern', mk('one', row2).done === true);
  show('one line: one short of it does not', mk('one', [10, 11, 13]).done === false);
  show('one line, nothing marked: the claim is faint', mk('one', []).done === false);
  show('two lines: one row is not enough, two are', mk('two', row2).done === false && mk('two', row2.concat([0, 1, 2, 3, 4])).done === true);
  show('four corners: the four corners', mk('corners', [0, 4, 20]).done === false && mk('corners', [0, 4, 20, 24]).done === true);
  show('full house: every tile', mk('full', row2).done === false);
  var r = mk('one', row2).rows;
  show('outline, one line done: that row, solid', r.length === 1 && r[0].r === 2 && r[0].done === true, JSON.stringify(r));
  r = mk('one', [0, 1, 2, 5]).rows;
  show('outline, no line yet: the closest row, dashed', r.length === 1 && r[0].r === 0 && r[0].done === false, JSON.stringify(r));
  r = mk('two', row2.concat([20, 21, 22])).rows;
  show('outline, two lines with one done: the done row solid and the next closest dashed', r.length === 2 && r[0].r === 2 && r[0].done && r[1].r === 4 && !r[1].done, JSON.stringify(r));
  show('"Highlight my lines" starts off unless this phone turned it on, and is remembered', /function loadHl\(\)\{ try\{ return localStorage\.getItem\("vp-mhl"\)==="1"; \}/.test(PLAY) && /var _hl=false;/.test(PLAY));
})();

/* ======================================================================================= 5 */
print('\n== 5. the venue\'s ad on the phone: its own pictures, in date ==');
(function () {
  var w = { document: { getElementById: function () { return null; } } };
  new Function('window', AD)(w);
  var A = w.VPPhoneAd;
  var S = [{ image_url: 'https://x.supabase.co/a.jpg' }, { head: 'Text slide' }, { image_url: 'http://plain.example/b.jpg' },
           { image_url: 'https://x/c.jpg', starts: '2026-11-10' }, { image_url: 'https://x/d.jpg', ends: '2026-11-01' },
           { image_url: 'https://x/e.jpg', starts: '2026-11-01', ends: '2026-11-30' }, { image_url: 'https://x/f.jpg?a=&#41;' }, null, 'junk'];
  var got = A.pick(S, '2026-11-05');
  show('pictures with a plain https address only, in date on the phone\'s day', got.join(',') === 'https://x.supabase.co/a.jpg,https://x/e.jpg', got.join(','));
  var many = []; for (var i = 0; i < 20; i++) many.push({ image_url: 'https://x/' + i + '.jpg' });
  show('eight at most', A.pick(many, '2026-11-05').length === 8);
  show('none: nothing (never an empty box)', A.pick([], '2026-11-05').length === 0 && A.pick(null).length === 0);
  show('the phone shows the ad on the lobby and after the game only', /var AD_VIEWS=\{ vWait:1, vLost:1, vWon:1 \};/.test(PLAY) && /VPPhoneAd\.show\(!!AD_VIEWS\[which\]\)/.test(PLAY));
  show('in ONE place: a single #vpAd slot, after the screens and just before our logo at the foot', (PLAY.match(/id="vpAd"/g) || []).length === 1 && PLAY.indexOf('<div id="vpAd" hidden></div>') < PLAY.indexOf('<div class="pfoot">') && PLAY.indexOf('<div id="vpAd" hidden></div>') > PLAY.indexOf('id="vLost"'));
  show('the phone asks for the slides with its join lookup (ad:1), no extra request', PLAY.indexOf('playerPost("/join/info",{ code:P.room, ad:1 })') > 0);
})();

/* ======================================================================================= 6 */
print('\n== 6. the game Worker: slides only for the phone that asks ==');
await (async function () {
  var reads = 0, fail = false, ROWS = [{ slides: [{ image_url: 'https://x.supabase.co/s1.jpg', starts: '2026-11-01', ends: 'soon' }, { head: 'Trivia Thursdays' },
    { image_url: 'http://x/s2.jpg' }, { image_url: 'https://x/s3.jpg' }] }];
  var body = { format: 'musical_bingo', venue_name: 'Tugun Bowls Club', collect: { first_name: true } };
  var env = {};
  function sbGet(e, table, q) { reads++; if (fail) throw new Error('db down'); if (table !== 'vp_venue_screen' || q.indexOf('venue_id=eq.v1') !== 0 || q.indexOf('limit=1') < 0) throw new Error('wrong read ' + table + ' ' + q); return Promise.resolve(ROWS); }
  function enc(s) { return encodeURIComponent(s); }
  var lookups = 0;
  async function joinInfoLookup() { lookups++; return { keep: true, body: JSON.parse(JSON.stringify(body)), venueId: 'v1' }; }
  async function readJson(r) { return r.b; }
  var src = [/const JOIN_INFO_TTL_MS = \d+;/, /const JOIN_INFO_STATIC_TTL_MS = \d+;/, /const JOIN_INFO_CACHE_MAX = \d+;[^\n]*/, /const joinInfoCache = new Map\(\);[^\n]*/, /const joinInfoStatic = new Map\(\);[^\n]*/]
    .map(function (re) { var m = re.exec(GAME); if (!m) throw new Error('cannot find ' + re); return m[0].replace('const ', 'var '); }).join('\n');
  src += '\n' + lift(GAME, 'joinInfoKeep', 'game Worker') + lift(GAME, 'joinInfoStaticRead', 'game Worker', true) + lift(GAME, 'handleJoinInfo', 'game Worker', true) +
         lift(GAME, 'joinInfoWithSlides', 'game Worker', true) + lift(GAME, 'phoneSlides', 'game Worker') +
         lift(GAME, 'joinInfoScreenRow', 'game Worker', true) + lift(GAME, 'joinInfoWithLogo', 'game Worker', true) + lift(GAME, 'phoneLogoUrl', 'game Worker') +   // the header logo rides the same read (INBOX 1023)
         lift(GAME, 'publicEvents', 'game Worker');   // the What's on nights ride the same read (INBOX 110)
  var W = new Function('sbGet', 'enc', 'joinInfoLookup', 'readJson', src + '\nreturn { h: handleJoinInfo, p: phoneSlides, cache: joinInfoCache, stat: joinInfoStatic };')(sbGet, enc, joinInfoLookup, readJson);
  function json(o) { return o; }
  var plain = await W.h({ b: { code: 'K7MQ2P' } }, env, json);
  /* Since 2 Dec 2026 (INBOX 1023) every answer carries the venue's header logo, read from the same 30 s copy of the screen row as the ad. */
  show('a phone that does not ask (bingo): the answer is what it was plus only the header logo, no slides, one read of the screen row', !('slides' in plain) && reads === 1 && JSON.stringify(plain) === JSON.stringify(Object.assign({}, body, { logo_url: '' })), JSON.stringify(plain));
  var ad = await W.h({ b: { code: 'K7MQ2P', ad: 1 } }, env, json);
  show('the musical phone (ad:1): the same answer plus the venue\'s slides, from that same kept read', ad.venue_name === 'Tugun Bowls Club' && Array.isArray(ad.slides) && reads === 1, JSON.stringify(ad));
  show('pictures with a plain https address only; a text slide and an http one stay on the TV; a bad date is dropped, a good one kept',
       JSON.stringify(ad.slides) === JSON.stringify([{ image_url: 'https://x.supabase.co/s1.jpg', starts: '2026-11-01' }, { image_url: 'https://x/s3.jpg' }]), JSON.stringify(ad.slides));
  show('the answer it hands out is a copy: the kept body never gains the slides', !('slides' in W.cache.get('K7MQ2P').body));
  var ad2 = await W.h({ b: { code: 'K7MQ2P', ad: true } }, env, json);
  show('the next phone in the room is answered from the kept copies: no lookup, no read', lookups === 1 && reads === 1 && ad2.slides.length === 2, [lookups, reads]);
  await W.h({ b: { code: 'K7MQ2P', ad: 1, fresh: 1 } }, env, json);
  show('a fresh:1 lookup reads the venue again, but NOT the slides (a picture a few seconds old is harmless)', lookups === 2 && reads === 1, [lookups, reads]);
  W.stat.clear(); W.cache.clear(); fail = true;
  var down = await W.h({ b: { code: 'K7MQ2P', ad: 1 } }, env, json);
  show('a failed slides read is no slides, and the phone still gets its join answer', down.venue_name === 'Tugun Bowls Club' && down.slides.length === 0 && down.collect.first_name === true, JSON.stringify(down));
  show('eight slides at most', W.p(new Array(20).join('x').split('x').map(function (_, i) { return { image_url: 'https://x/' + i + '.jpg' }; })).length === 8);
  show('rubbish is no slides, never a throw', W.p(null).length === 0 && W.p('x').length === 0 && W.p([null, 3, { image_url: 5 }]).length === 0);
})();

/* ======================================================================================= 7 */
print('\n== 7. the player\'s card never says "bingo" (only the game\'s name "musical bingo") ==');
(function () {
  /* the page with its comments taken out: what is left is markup and code */
  var t = PLAY.replace(/<!--[\s\S]*?-->/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:"'\\])\/\/[^\n]*/g, '$1');
  var body = t.slice(t.indexOf('<body'));
  /* the words a player can see or hear: text between tags, attribute words (aria-label, title, placeholder, alt,
     value) and every quoted sentence in the script (a string with a space in it, which is how every note, toast and
     label on the page is written, and any string that is the word itself, like "BINGO!"; ids and class names like
     "bingoBtn" are neither) */
  var words = [];
  var html = body.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ');
  html.replace(/>([^<]+)</g, function (_, x) { if (x.trim()) words.push(x.trim()); return _; });
  html.replace(/\b(aria-label|title|placeholder|alt|value)="([^"]*)"/g, function (_, k, v) { words.push(v); return _; });
  var head = t.slice(0, t.indexOf('<body')); var tt = head.match(/<title>([^<]*)<\/title>/); if (tt) words.push(tt[1]);
  var js = (t.match(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/g) || []).join('\n');
  js.replace(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g, function (_, a, b2) { var x = a !== undefined ? a : b2; if (/\s/.test(x) || /\bbingo\b/i.test(x)) words.push(x); return _; });
  var bad7 = words.filter(function (w) { return /bingo/i.test(w.replace(/musical[\s\u00a0]+bingo/ig, '')); });
  show('the phone page was read: its markup and its script\'s sentences (more than 150 found)', words.length > 150, words.length);
  show('no customer-visible "bingo" on the musical phone, other than the name "musical bingo"', bad7.length === 0, bad7.slice(0, 6).join(' | '));
  show('the claim says what the player has, never BINGO: "I\'ve got a line", "I\'ve got two lines", "Full house"',
       /one:"I've got a line"/.test(PLAY) && /two:"I've got two lines"/.test(PLAY) && /full:"Full house"/.test(PLAY) && /id="bingoBtn">I've got a line</.test(PLAY));
})();

/* ======================================================================================= 8 */
/* NO "the prize" ON THE WALL (Jobs row 1141, 5 Dec 2026). The musical bingo wall: the console's stand-in "the prize" (any
   case, any spaces), an empty prize and no prize at all show nothing; a prize a host typed shows exactly as typed, "the prize
   fund" included. Each wall state x each kind of prize, on the real functions; then the console's side. */
print('\n== 8. no "the prize" on the musical bingo wall ==');
(function () {
  var HOST = readFile('venueplay/app/musical/host.html');
  var dm = /var state=\{ phase:"lobby", pattern:"one", prize:"([^"]*)", played:\[\]/.exec(SCREEN);
  var LONG = 'Two nights for two at the Hotel on the hill with breakfast, dinner on the Saturday and a late checkout on the Sunday morning';
  var KINDS = [
    { k: 'no prize sent yet (the wall\'s own start)', p: dm ? dm[1] : 'NO STATE LINE', none: true },
    { k: 'the console default "the prize"', p: 'the prize', none: true },
    { k: '"The Prize " (another case, spaces)', p: ' The Prize ', none: true },
    { k: 'empty (a host message set it to "")', p: '', none: true },
    { k: 'a real prize "Meat tray"', p: 'Meat tray', line: 'One line across wins: Meat tray' },
    { k: '"the prize fund" (has the words, is not the default)', p: 'the prize fund', line: 'One line across wins: the prize fund' },
    { k: 'accents "Café voucher, crème brûlée"', p: 'Café voucher, crème brûlée', line: 'One line across wins: Café voucher, crème brûlée' },
    { k: 'a long prize', p: LONG, line: 'One line across wins: ' + LONG },
    /* the setup wizard's no prize (main 1147): "One line wins a No prize this round" went up on the wall */
    { k: 'the wizard\'s ticked box "No prize"', p: 'No prize', none: true },
    { k: 'a round for no prize "No prize this round"', p: 'No prize this round', none: true },
    { k: '" no  PRIZE   this ROUND " (another case, spaces)', p: ' no  PRIZE   this ROUND ', none: true },
    { k: '"No prize needed bar tab" (starts with the words, is a prize)', p: 'No prize needed bar tab', line: 'One line across wins: No prize needed bar tab' }
  ];
  var winBox = SCREEN.slice(SCREEN.indexOf('id="tvWin"'), SCREEN.indexOf('id="tvWin"') + 600);
  show('the wall starts with no prize at all, and no element on it holds the words "the prize" (lobby, playing, winner)', !!dm && dm[1] === '' &&
       !/>\s*the prize\s*</i.test(SCREEN) && /<b id="tvPrize"><\/b>/.test(SCREEN) && /<div class="winslabel" id="winsLabelM">Wins<\/div>\n    <div class="winprize" id="winPrizeVal"><\/div>/.test(winBox), dm && dm[1]);
  show('the lobby (join screen) carries no prize at all, as approved (v5 join): nothing to leak', !/tvPrize|winPrizeVal/.test(SCREEN.slice(SCREEN.indexOf('id="tvLobby"'), SCREEN.indexOf('id="tvRun"'))));
  var els = {};
  function $(id) { return els[id] || (els[id] = { style: {}, textContent: '', setAttribute: function (k, v) { this[k] = v; }, removeAttribute: function (k) { delete this[k]; } }); }   // renderMeta sets data-fit (winsFitStep, Tue 8 clip fix)
  var state = { pattern: 'one', prize: '' };
  var PATTERN_NAMES = { one: 'One line across', two: 'Two lines across' };
  var shortLine = SCREEN.slice(SCREEN.indexOf('var PATTERN_SHORT='), SCREEN.indexOf('var PATTERN_SHORT=') + 200).split('\n')[0];
  var f = new Function('$', 'state', 'PATTERN_NAMES', shortLine + '\n' + lift(SCREEN, 'winsLine', 'musical/screen.html') + lift(SCREEN, 'winsFitStep', 'musical/screen.html') + lift(SCREEN, 'shownPrize', 'musical/screen.html') +
            lift(SCREEN, 'paintWinPrize', 'musical/screen.html') + lift(SCREEN, 'renderMeta', 'musical/screen.html') + 'return { meta: renderMeta, win: paintWinPrize, shown: shownPrize };')($, state, PATTERN_NAMES);
  var endLine = /_endWins\.push\(\{ who:m\.name\|\|"Player", prize:shownPrize\(state\.prize\) \}\);[^\n]*\n\s*\$\("winName"\)\.textContent=m\.name\|\|"Player";\n\s*paintWinPrize\(\);/.test(SCREEN);
  KINDS.forEach(function (c) {
    els = {}; state.prize = c.p; f.meta();
    show('playing, ' + c.k + ': ' + (c.none ? '"One line across wins", no prize' : '"' + c.line.slice(0, 40) + '" exactly as typed'),
         c.none ? ($('tvWins').textContent === 'One line across wins' && $('tvPrize').textContent === '') : ($('tvWins').textContent === c.line && $('tvPrize').textContent === c.p),
         JSON.stringify([$('tvWins').textContent, $('tvPrize').textContent]));
    els = {}; f.win();
    show('winner, ' + c.k + ': ' + (c.none ? 'no "Wins" and no prize, the name carries it' : '"Wins" and the prize exactly as before'),
         c.none ? ($('winPrizeVal').textContent === '' && $('winPrizeVal').style.display === 'none' && $('winsLabelM').style.display === 'none')
                : ($('winPrizeVal').textContent === c.p && $('winPrizeVal').style.display === '' && $('winsLabelM').style.display === ''),
         JSON.stringify([$('winPrizeVal').textContent, $('winPrizeVal').style.display, $('winsLabelM').style.display]));
    show('end-of-game list, ' + c.k + ': ' + (c.none ? 'no prize' : 'the prize exactly as typed'), endLine && f.shown(c.p) === (c.none ? '' : c.p), f.shown(c.p));
  });
  var wp = new Function(lift(HOST, 'wallPrize', 'musical/host.html') + 'return wallPrize;')();
  show('the musical console tells the screens "" for "the prize", "The Prize ", "", blanks and no value, and any typed prize exactly as typed',
       wp('the prize') === '' && wp(' The Prize ') === '' && wp('') === '' && wp('  ') === '' && wp(undefined) === '' &&
       wp('Meat tray') === 'Meat tray' && wp(' Meat tray ') === ' Meat tray ' && f.shown(' Meat tray ') === ' Meat tray ' && wp('the prize fund') === 'the prize fund' && wp('Café voucher, crème brûlée') === 'Café voucher, crème brûlée' && wp(LONG) === LONG);
  show('the musical console tells the screens "" for the setup wizard\'s "No prize" and "No prize this round" (any case, any spaces), and only those',
       wp('No prize') === '' && wp(' no PRIZE ') === '' && wp('No prize this round') === '' && wp('No  prize\tthis round ') === '' &&
       wp('No prize needed bar tab') === 'No prize needed bar tab' && wp('No prizes') === 'No prizes' && wp('No prize this round, next round a meat tray') === 'No prize this round, next round a meat tray');
  /* ONE RULE IN ALL FOUR PLACES: the bingo TV, the bingo console, the musical wall and the musical console */
  var TVP = readFile('venueplay/tv.html'), CONP = readFile('venueplay/app/index.html');
  var body = function (t, n, l) { var x = lift(t, n, l); return x.slice(x.indexOf('{')); };
  var rule = body(SCREEN, 'shownPrize', 'musical/screen.html');
  show('the same no-prize rule, word for word, in tv.html shownPrize, app/index.html wallPrize, musical/screen.html shownPrize and musical/host.html wallPrize',
       body(TVP, 'shownPrize', 'tv.html') === rule && body(CONP, 'wallPrize', 'app/index.html') === rule && body(HOST, 'wallPrize', 'musical/host.html') === rule &&
       /t==="no prize" \|\| t==="no prize this round"/.test(rule), rule);
  /* the words covered are exactly the words the setup wizard writes: if the wizard ever says it another way, this goes red */
  var GS = readFile('venueplay/app/vp-gamesetup.js'), SU = readFile('venueplay/app/vp-setupuse.js');
  var gsWords = (GS.match(/inp\.value = "([^"]*)"/g) || []).map(function (x) { return x.slice(13, -1); });
  show('the wizard writes only "No prize" in a prize box and the consoles fill only "No prize this round" for a round for no prize, both no prize on every wall',
       gsWords.length === 2 && gsWords.every(function (w) { return w === 'No prize'; }) && /var NO_PRIZE = "No prize this round";/.test(SU) &&
       f.shown('No prize') === '' && f.shown('No prize this round') === '', JSON.stringify(gsWords));
  show('its state, started and carry-on messages all carry wallPrize(G.prize), none the raw G.prize',
       /bcast\(\{ t:"state", pattern:G\.pattern, prize:wallPrize\(G\.prize\),/.test(HOST) && /bcast\(\{ t:"started", pattern:G\.pattern, prize:wallPrize\(G\.prize\),/.test(HOST) &&
       /bcast\(\{ t:"carryon", pattern:G\.pattern, prize:wallPrize\(G\.prize\),/.test(HOST) && !/bcast\(\{[^}]*prize:G\.prize\b/.test(HOST));
  show('the prize box still starts empty and Open lobby still refuses an empty one',
       /<input type="text" id="prizeInput" placeholder="e\.g\. \$50 bar tab" maxlength="48">/.test(HOST) &&   // Tue 8 prize cap: 48 characters
       /var pz=musicalPrizeCap\(\$\("prizeInput"\)\.value\|\|""\);\n    if\(!pz\)\{\n      hostError\("Put in what they are playing for first\."\);[\s\S]{0,200}?return;\n    \}\n[\s\S]{0,300}?\n    G\.prize=pz;/.test(HOST));   // musicalPrizeCap trims as before, then caps
})();

print('');
print(bad ? (bad + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('FAIL ' + e); throw e; });
