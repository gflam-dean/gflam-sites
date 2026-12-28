/* ONE NAME FOR EACH WINNING PATTERN ON EVERY SCREEN (Dean, 2 Dec 2026, INBOX 1021).

   Dean saw the musical bingo TV say "One line wins a meat tray" while the player's phone said "One line
   across". The musical TV kept a second, shorter list of names (PATTERN_SHORT) for its one sentence, and the
   host console's own dropdown said "One line (any full row)" and "Two lines", and its carry-on buttons had a
   third list (CARRY_LABELS, "Two lines"). Now the TV, the phone and the console all read the names below.

   THE CANONICAL NAMES are this file's CANON table. The three musical pages and the number bingo pages each keep
   their own copy (a page must never depend on a new script to paint a game), and this suite holds every copy to
   CANON, so an edit that changes one screen and not the others goes red here.

     MUSICAL BINGO (5x5 card, free centre): "One line" counts rows only, so it is "One line across" everywhere
     (a column or a diagonal would look like a line to anyone who has played bingo elsewhere), and "Two lines
     across". "Any line" is its full name with a description where there is room (the console's dropdown, the
     TV's Pattern line: "Any line (across, down or diagonal)"), and plain "Any line" on the phone and in the TV's
     sentence (Dean, 11 Nov 2026, INBOX 256).
     NUMBER BINGO (3x9 ticket: a line can only be a row): "One line", "Two lines", "Full house", "Four corners",
     "Top line", "Middle line", "Bottom line". The console's dropdown adds "(any row)" to One line for the host.

   1. musical: the TV's, the phone's and the console's PATTERN_NAMES are CANON, key for key
   2. musical: the TV's one sentence RUNS (winsLine) and says "One line across wins: Meat tray"; every short name
      is CANON's
   3. musical: the console's dropdown text and the default words painted before the script runs (TV Pattern line,
      phone pill and card head, console Played/Pattern box) are CANON's
   4. musical: the carry-on buttons RUN (afterWin) and say "Two lines across" and "Full house"
   5. musical: THE LINT. No old variant in the script or markup of any musical screen (comments stripped):
      "One line" not followed by " across", "Two lines" not followed by " across", any "line wins" written out
      (the sentence is built from the names), "(any full row)", "(any row)"
   6. number bingo: the TV's, the phone's and the console's maps and dropdown are CANON, and none of them has
      picked up a musical name ("One line across") or "One line wins"
   7. musical: the TV sentence stays on two lines above the strip with a two-line title and a 48 or 120 character
      prize (line clamp, the size steps RUN, and the bound worked out from the wall's CSS at about 0.55em a
      character). The site-wide lint of the old words is tools/pattern-words-sitewide.test.py.

   Run: jsc tools/test-pattern-names-2dec.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + saw : '')); } }
function lift(text, name, label) {
  var i = text.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + label + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}
/* The object literal after "var NAME=" on one line, evaluated. A missing table is a crash, not a pass. */
function lit(name, text, label) {
  var i = text.indexOf('var ' + name + '=');
  if (i < 0) throw new Error('cannot find var ' + name + ' in ' + label);
  var line = text.slice(i, text.indexOf('\n', i));
  return new Function(line + '\nreturn ' + name + ';')();
}
function options(text, id) {
  var i = text.indexOf('<select id="' + id + '"');
  if (i < 0) throw new Error('cannot find select ' + id);
  var body = text.slice(i, text.indexOf('</select>', i)), out = {}, re = /<option value="([^"]+)"[^>]*>([^<]*)<\/option>/g, m;
  while ((m = re.exec(body))) out[m[1]] = m[2];
  return out;
}
function textOf(text, id) {
  var m = new RegExp('id="' + id + '"[^>]*>([^<]*)<').exec(text);
  return m ? m[1] : '(no element ' + id + ')';
}
/* Script and markup with the comments taken out: block, line and HTML comments. */
function code(text) {
  return text.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
    .filter(function (l) { return !/^\s*\/\//.test(l); }).join('\n');
}
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

var CANON = {
  musical: { any: 'Any line (across, down or diagonal)', one: 'One line across', two: 'Two lines across', corners: 'Four corners', full: 'Full house' },
  musicalShort: { any: 'Any line', one: 'One line across', two: 'Two lines across', corners: 'Four corners', full: 'Full house' },
  number: { one: 'One line', two: 'Two lines', full: 'Full house', corners: 'Four corners', top: 'Top line', middle: 'Middle line', bottom: 'Bottom line' }
};

var TV = readFile('venueplay/app/musical/screen.html');
var PHONE = readFile('venueplay/app/musical/play.html');
var HOST = readFile('venueplay/app/musical/host.html');
var BTV = readFile('venueplay/tv.html');
var BPHONE = readFile('venueplay/play.html');
var BHOST = readFile('venueplay/app/index.html');

print('\n== 1. musical: one PATTERN_NAMES on the TV, the phone and the console ==');
show('the TV: ' + JSON.stringify(CANON.musical), same(lit('PATTERN_NAMES', TV, 'TV'), CANON.musical), JSON.stringify(lit('PATTERN_NAMES', TV, 'TV')));
show('the console: the same', same(lit('PATTERN_NAMES', HOST, 'console'), CANON.musical), JSON.stringify(lit('PATTERN_NAMES', HOST, 'console')));
show('the phone: the same, with "Any line" short', same(lit('PATTERN_NAMES', PHONE, 'phone'), CANON.musicalShort), JSON.stringify(lit('PATTERN_NAMES', PHONE, 'phone')));

print('\n== 2. musical: the TV\'s one sentence uses the same names ==');
(function () {
  var short = lit('PATTERN_SHORT', TV, 'TV');
  show('the TV\'s short names are the phone\'s: ' + JSON.stringify(CANON.musicalShort), same(short, CANON.musicalShort), JSON.stringify(short));
  var wl = new Function('PATTERN_NAMES', 'PATTERN_SHORT', lift(TV, 'winsLine', 'TV') + lift(TV, 'shownPrize', 'TV') + 'return winsLine;')(CANON.musical, short);
  show('One line, Meat tray: "One line across wins: Meat tray" (it said "One line wins a Meat tray"; row 767)', wl('one', 'Meat tray') === 'One line across wins: Meat tray', wl('one', 'Meat tray'));
  show('Two lines, esky: "Two lines across wins: esky"', wl('two', 'esky') === 'Two lines across wins: esky', wl('two', 'esky'));
  show('Any line, Meat tray: "Any line wins: Meat tray"', wl('any', 'Meat tray') === 'Any line wins: Meat tray', wl('any', 'Meat tray'));
  show('an unknown pattern falls back to "One line across"', wl('odd', '') === 'One line across wins', wl('odd', ''));
})();

print('\n== 3. musical: the console\'s dropdown and the words painted before the script runs ==');
(function () {
  var o = options(HOST, 'patternSel');
  show('the console dropdown: ' + JSON.stringify(CANON.musical), same(o, CANON.musical), JSON.stringify(o));
  show('the TV\'s Pattern line starts as "One line across"', textOf(TV, 'tvPattern') === 'One line across', textOf(TV, 'tvPattern'));
  show('the phone\'s pill starts as "One line across"', textOf(PHONE, 'hdrPat') === 'One line across', textOf(PHONE, 'hdrPat'));
  show('the phone\'s card head starts as "One line across"', textOf(PHONE, 'cardPat') === 'One line across', textOf(PHONE, 'cardPat'));
  show('the console\'s Pattern box starts as "One line across"', textOf(HOST, 'livePattern') === 'One line across', textOf(HOST, 'livePattern'));
})();

print('\n== 4. musical: the carry-on buttons after a win ==');
(function () {
  var src = lift(HOST, 'nextPat', 'console') + lift(HOST, 'nextPatOptions', 'console') + ['afterWin', 'winnerMsg', 'showWonBox', 'holdWin', 'notePaid'].map(function (n) { return lift(HOST, n, 'console'); }).join('');
  function el() { return { hidden: true, value: '', textContent: '', innerHTML: '', disabled: false, focus: function () {}, classList: { add: function () {}, remove: function () {} } }; }
  var els = {};
  var env = { G: { pattern: 'one', prize: 'Meat tray', prizesWon: [], playedOrder: [], claims: [], status: 'running' }, PATTERN_NAMES: lit('PATTERN_NAMES', HOST, 'console'),
    $: function (id) { return els[id] || (els[id] = el()); }, esc: function (s) { return String(s); }, joinNames: function (n) { return n.join(' & '); },
    bcast: function () {}, fillRoundPrize: function () {}, syncCarry: function () {}, apiPost: function () { return { then: function () { return this; }, catch: function () { return this; } }; },
    saveLobby: function () {}, saveMusic: function () {}, renderConsole: function () {}, toast: function () {}, setTimeout: function () {}, window: {}, localStorage: {} };
  var names = Object.keys(env);
  var run;
  try { run = new Function(names.join(','), src + '\nreturn afterWin;').apply(null, names.map(function (k) { return env[k]; })); }
  catch (e) { show('afterWin lifts and runs', false, String(e)); return; }
  var err = '';
  try { run([{ name: 'Sam', pid: 'p1', cardNo: 7 }]); } catch (e) { err = String(e); }
  var html = (els.carryPats || {}).innerHTML || '';
  var labels = (html.match(/data-carrypat="[a-z]+">([^<]+)</g) || []).map(function (x) { return x.replace(/^.*">/, '').slice(0, -1); });
  show('after One line across the buttons say "Two lines across" and "Full house"', same(labels, ['Two lines across', 'Full house']), JSON.stringify(labels) + ' ' + html.slice(0, 200) + ' ' + err);
  show('no separate carry-on name list is left in the console', HOST.indexOf('CARRY_LABELS') < 0);
})();

print('\n== 5. musical: no old variant anywhere on the three screens (the lint) ==');
[['the TV', TV], ['the phone', PHONE], ['the console', HOST]].forEach(function (p) {
  var c = code(p[1]), hits = [];
  [/One line(?! across)/g, /Two lines(?! across)/g, /lines? wins/g, /any full row/g, /\(any row\)/g].forEach(function (re) {
    var m; while ((m = re.exec(c))) hits.push(c.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\n/g, ' '));
  });
  show(p[0] + ': no "One line" / "Two lines" without "across", no "One line wins", no "(any full row)"', hits.length === 0, hits.slice(0, 4).join(' | '));
  show(p[0] + ': and it does name "One line across" (the lint read the page)', c.indexOf('One line across') >= 0);
});

print('\n== 6. number bingo: one set of names on its TV, phone and console ==');
show('the TV: ' + JSON.stringify(CANON.number), same(lit('PATTERN_NAMES', BTV, 'bingo TV'), CANON.number), JSON.stringify(lit('PATTERN_NAMES', BTV, 'bingo TV')));
show('the phone: the same', same(lit('PATTERN_NAMES', BPHONE, 'bingo phone'), CANON.number), JSON.stringify(lit('PATTERN_NAMES', BPHONE, 'bingo phone')));
show('the console: the same', same(lit('PATTERN_NAMES', BHOST, 'bingo console'), CANON.number), JSON.stringify(lit('PATTERN_NAMES', BHOST, 'bingo console')));
(function () {
  var o = options(BHOST, 'patternSel'), want = JSON.parse(JSON.stringify(CANON.number));
  want.one = 'One line (any row)';
  show('the console dropdown: CANON, with "(any row)" after One line for the host', same(o, want), JSON.stringify(o));
  var all = lit('ALL_PATTERNS', BHOST, 'bingo console'), m = {};
  all.forEach(function (p) { m[p[0]] = p[1]; });
  show('the console\'s ALL_PATTERNS: CANON', same(m, CANON.number), JSON.stringify(m));
  var stray = [['TV', BTV], ['phone', BPHONE], ['console', BHOST]].filter(function (p) { return /One line across|One line wins|Two lines across/.test(code(p[1])); }).map(function (p) { return p[0]; });
  show('no number bingo screen has a musical name or "One line wins"', stray.length === 0, stray.join(', '));
})();

print('\n== 7. musical: the TV sentence stays on two lines, above the strip ==');
/* The review of 1021 (2 Dec 2026): "One line across wins a " is 23 characters where "One line wins a " was 16, nothing
   limits the prize on the console (the Worker cuts a SAVED prize at 120, the live one not at all), and with a
   two-line song title three lines of sentence ran over the "played so far" strip; a 120-character prize ran off
   the bottom of the screen. No suite here can measure a painted page, so this reads the wall's own CSS numbers and
   works the layout out: the sentence's top is the text column's top plus the eyebrow, the title at its full
   two-line height, the artist and the sentence's margin; its lines are a greedy word wrap at an ESTIMATED 0.55em a
   character (Hanken Grotesk 800 is not in the repo to measure) over the column's width. Chrome owes the real look
   (see builds/row-1021-2dec.md). */
(function () {
  function rule(sel) {
    var i = TV.indexOf('\n  ' + sel + '{');
    if (i < 0) return '';
    var s = TV.indexOf('{', i + 3 + sel.length - 1);
    return TV.slice(s + 1, TV.indexOf('}', s));
  }
  function prop(body, name) {
    var m = new RegExp('(?:^|;)' + name.replace(/[-[\]]/g, '\\$&') + ':([^;]+)').exec(body);
    return m ? m[1].trim() : '';
  }
  function num(v) { return parseFloat(String(v).replace(/^calc\(/, '')); }
  var mcol = rule('.mcol'), eye = rule('#tvRun .eyebrow'), title = rule('#tvRun .nowtitle'), artist = rule('#tvRun .nowartist');
  var wins = rule('.mwins'), strip = rule('.mstrip');
  if (!mcol || !eye || !title || !artist || !wins || !strip) { show('the wall\'s layout rules are all found', false, [!!mcol, !!eye, !!title, !!artist, !!wins, !!strip].join()); return; }
  var colW = 100 - num(prop(mcol, 'left')) - num(prop(mcol, 'right'));
  var start = num(prop(mcol, 'top')) + num(prop(eye, 'font-size')) * num(prop(eye, 'line-height'))
    + num(prop(title, 'margin')) + num(prop(title, 'max-height'))
    + num(prop(artist, 'margin-top')) + num(prop(artist, 'font-size')) * num(prop(artist, 'line-height'))
    + num(prop(wins, 'margin-top'));
  var stripTop = num(prop(strip, 'top')), lh = num(prop(wins, 'line-height'));
  /* THE COLUMN'S OWN BOTTOM (games Chrome run, 7 Dec 2026): every case below ended above the strip by these numbers, and
     on the wall the second line was sliced in half all the same, because the text column (.mcol, a flex column) was
     31.4cqw high, ending at 41.3cqw, and squeezed the sentence (overflow hidden, so it shrinks) into what was left. So
     the sentence must also end inside the column, the column must not run into the strip, and the sentence must never
     shrink (flex:none). */
  var colBottom = num(prop(mcol, 'top')) + num(prop(mcol, 'height')), songno = rule('.msongno'), songTop = num(prop(songno, 'top'));
  print('  (sentence top ' + start.toFixed(2) + 'cqw with a two-line title, column bottom ' + colBottom.toFixed(2) + 'cqw, strip at ' + stripTop + 'cqw, column ' + colW + 'cqw wide)');
  show('the text column ends at or above the strip, never over it (' + colBottom.toFixed(2) + ' <= ' + stripTop + 'cqw)', colBottom <= stripTop + 1e-9, colBottom.toFixed(2));
  show('the sentence never shrinks to fit the column (.mwins flex:none: it is overflow hidden, so a flex column would squeeze it)', prop(wins, 'flex') === 'none', prop(wins, 'flex'));
  show('the column holds a two-line title and a two-line sentence at the full 2.7cqw unsqueezed (' + (start + 2 * lh * num(prop(wins, 'font-size'))).toFixed(2) + ' <= ' + colBottom.toFixed(2) + 'cqw)',
    start + 2 * lh * num(prop(wins, 'font-size')) <= colBottom + 1e-9, (start + 2 * lh * num(prop(wins, 'font-size'))).toFixed(2));

  // the line limit: -webkit-line-clamp and the same two lines as a max-height, overflow hidden
  var clamp = parseInt(prop(wins, '-webkit-line-clamp'), 10), mh = prop(wins, 'max-height');
  var mhLines = /em$/.test(mh) ? Math.round(num(mh) / lh) : NaN;
  show('the sentence is held to two lines: -webkit-line-clamp:2, line-clamp:2, max-height 2.4em, overflow hidden',
    clamp === 2 && prop(wins, 'line-clamp') === '2' && mhLines === 2 && prop(wins, 'overflow') === 'hidden' && prop(wins, 'display') === '-webkit-box',
    wins);
  var maxLines = (clamp === 2 && mhLines === 2) ? 2 : Infinity;

  // the step-down: winsFitStep RUN, and each step's size
  var step = null;
  try { step = new Function(lift(TV, 'winsFitStep', 'TV') + 'return winsFitStep;')(); } catch (e) { show('winsFitStep is on the wall', false, String(e)); }
  var fs = { '': num(prop(wins, 'font-size')), '1': num(prop(rule('.mwins[data-fit="1"]'), 'font-size')), '2': num(prop(rule('.mwins[data-fit="2"]'), 'font-size')) };
  if (step) {
    var r = [56, 57, 68, 69, 145].map(function (n) { return step(new Array(n + 1).join('x')); });
    show('the step-down runs: 56 characters full size, 57 to 68 step 1, 69 and over step 2', same(r, ['', '1', '1', '2', '2']), JSON.stringify(r));
  }
  show('the steps are 2.7cqw, 2.3cqw and 2cqw', fs[''] === 2.7 && fs['1'] === 2.3 && fs['2'] === 2, JSON.stringify(fs));
  show('the smallest step is never under 2cqw (the "Now playing" size on the same wall)', fs['2'] >= num(prop(eye, 'font-size')), fs['2']);
  show('the wall sets the step from the sentence every time it is drawn',
    /\$\("tvWins"\)\.textContent=winsLine\(state\.pattern, state\.prize\);\n\s*var wf=winsFitStep\(\$\("tvWins"\)\.textContent\); if\(wf\) \$\("tvWins"\)\.setAttribute\("data-fit", wf\); else \$\("tvWins"\)\.removeAttribute\("data-fit"\);/.test(TV));
  // each step's threshold fits two lines by the estimate: 2 x floor(width / 0.55em) less 8 for the word lost at the break
  function cap(f) { return Math.floor(colW / (0.55 * f)); }
  show('by the 0.55em estimate each step holds its longest sentence in two lines (58 >= 56 at 2.7, 70 >= 68 at 2.3)',
    2 * cap(fs['']) - 8 >= 56 && 2 * cap(fs['1']) - 8 >= 68, [2 * cap(fs['']) - 8, 2 * cap(fs['1']) - 8].join());

  // the computed bound, for a two-line title and three prizes
  function lines(text, f) {
    var c = cap(f), n = 1, cur = 0;
    String(text).split(' ').forEach(function (w) { if (cur && cur + 1 + w.length > c) { n++; cur = w.length; } else cur += (cur ? 1 : 0) + w.length; });
    return n;
  }
  var wl = new Function('PATTERN_NAMES', 'PATTERN_SHORT', lift(TV, 'winsLine', 'TV') + lift(TV, 'shownPrize', 'TV') + 'return winsLine;')(CANON.musical, lit('PATTERN_SHORT', TV, 'TV'));
  var p48 = 'Meat tray, a slab and a $50 bar tab for the team';
  var p120 = 'Meat tray from Tugun Butchers, a slab of your choice, a $50 bar tab and two tickets to the Sunday roasts for the winners';
  show('the prizes are the lengths the review named (48 and 120 characters)', p48.length === 48 && p120.length === 120, p48.length + ',' + p120.length);
  [['Meat tray', 'Meat tray'], ['a 48-character prize', p48], ['a 120-character prize', p120]].forEach(function (pz) {
    ['one', 'two'].forEach(function (pat) {
      var s = wl(pat, pz[1]), k = step ? step(s) : '', f = fs[k] || fs[''], est = lines(s, f), shown = Math.min(est, maxLines);
      var bottom = start + shown * lh * f;
      show(CANON.musicalShort[pat] + ', ' + pz[0] + ' (' + s.length + ' characters): ' + shown + ' line' + (shown > 1 ? 's' : '') + ' at ' + f + 'cqw end at ' +
        bottom.toFixed(2) + 'cqw, inside the column (' + colBottom.toFixed(2) + ') and above the strip at ' + stripTop + (est > shown ? ' (the second line ends in "...")' : ''), bottom <= stripTop && bottom <= colBottom + 1e-9, bottom.toFixed(2));
    });
  });
  var ms = wl('one', 'Meat tray');
  show('a short prize keeps the full 2.7cqw on one line ("One line across wins: Meat tray")', (step ? step(ms) : '') === '' && lines(ms, fs['']) === 1);
  // tools/musical-newlook-in-chrome.test.py holds the one-line sentence under a two-line title above "14 songs played" (no tolerance)
  var oneBottom = start + lh * fs[''];
  show('under a two-line title a one-line sentence ends above the "14 songs played" line (' + oneBottom.toFixed(2) + ' < ' + songTop + 'cqw, the Chrome suite\'s rule)', songno !== '' && oneBottom < songTop - 0.05, oneBottom.toFixed(4));
  var s48 = wl('two', p48);
  show('a 48-character prize is shown whole, no "..." (Two lines across: ' + s48.length + ' characters, ' + lines(s48, fs[step ? step(s48) : '']) + ' lines by the estimate)',
    lines(s48, fs[step ? step(s48) : '']) <= 2 && maxLines === 2);
})();

print('');
print(bad ? (bad + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
if (bad) throw new Error(bad + ' failed');
