/* PHONES AT 320 AND A SHORT SCREEN, BY DESK STATIC ANALYSIS (20 Dec 2026, breaker B2, builds/full-audit-20dec/phones320-breaker.md).
   No browser: the numbers are computed from the CSS text the pages ship, as tools/test-phone-a11y-834.js does for colours.
     1. A fixed full-screen host dialog must scroll when it is taller than the window and must never clip its top. The musical
        console's carry-on box (title, two lines of words, a prize box, up to two pattern buttons, End game) is about 500px tall at
        320 wide; a phone on its side is 320 to 375px tall, so a flex-centred box with no overflow left End game off the screen
        and unreachable (the overlay is fixed, nothing scrolls). margin:auto inside a scrolling flex overlay centres a short box
        and top-aligns a tall one.
     2. The raffle, musical and members consoles ask for viewport-fit=cover but kept their words out of nothing: a phone on its
        side (notch 47px) drew the first 25px of every line under the notch.
     3. The staff purchase-raffle page: Undo was 34px tall, boxes were 15px (iOS zooms the page on focus under 16px) and the
        counts clipped to "1,2..." at 320 wide.
     4. The lobby's sign-up form (/app/vp-tonight.css): the button was 40px, the email box about 36px, a tick row 20px.
     5. Punters Reckon's Send (white 16px on pink, 3.6:1) is dark on pink (5.5:1) as the console's pink buttons are.
   Run from the repo root:  jsc tools/test-phones320-layout-20dec.js */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); } }
function lum(h) { h = h.replace('#', ''); var v = [0, 2, 4].map(function (i) { var x = parseInt(h.substr(i, 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
function ratio(a, b) { var x = lum(a), y = lum(b); if (x < y) { var t = x; x = y; y = t; } return (x + 0.05) / (y + 0.05); }
function rule(css, sel) {            // the declarations of the LAST rule whose selector text is exactly sel
  var out = null, re = /([^{}]+)\{([^{}]*)\}/g, m;
  while ((m = re.exec(css))) { if (m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim() === sel) out = m[2]; }
  return out;
}
function px(decl, prop) { if (decl === null) return NaN; var m = new RegExp('(?:^|[;\\s])' + prop + '\\s*:\\s*([\\d.]+)px').exec(decl); return m ? parseFloat(m[1]) : NaN; }

print('1. host dialogs scroll and never clip their top');
['musical', 'trivia', 'raffle', 'members'].forEach(function (g) {
  var h = readFile('venueplay/app/' + g + '/host.html');
  var m = rule(h, '.vp-modal'), b = rule(h, '.vp-modal-box');
  show(g + ' host: .vp-modal scrolls (overflow-y:auto) and keeps the top reachable (align-items:flex-start)', m !== null && /overflow-y\s*:\s*auto/.test(m) && /align-items\s*:\s*flex-start/.test(m), m);
  show(g + ' host: .vp-modal-box centres with margin:auto (a short box centred, a tall one from the top)', b !== null && /margin\s*:\s*auto/.test(b), b);
});
(function () {
  var h = readFile('venueplay/app/members/host.html'), a = rule(h, '.ask'), b = rule(h, '.askbox');
  show('members host: .ask (the draw-again question) scrolls and keeps its top', a !== null && /overflow-y\s*:\s*auto/.test(a) && /align-items\s*:\s*flex-start/.test(a), a);
  show('members host: .askbox centres with margin:auto', b !== null && /margin\s*:\s*auto/.test(b), b);
})();

print('2. the consoles that ask for viewport-fit=cover keep their words out of the notch');
['musical', 'raffle', 'members'].forEach(function (g) {
  var h = readFile('venueplay/app/' + g + '/host.html');
  show(g + ' host: .bar and .wrap pad left and right by the safe-area inset', /\.bar,\s*\.wrap\s*\{[^}]*env\(safe-area-inset-left/.test(h) && /\.bar,\s*\.wrap\s*\{[^}]*env\(safe-area-inset-right/.test(h));
  show(g + ' host: the header clears the top inset', /header\s*\{[^}]*padding-top\s*:\s*env\(safe-area-inset-top/.test(h));
});

print('3. purchase raffle (staff phone)');
(function () {
  var h = readFile('venueplay/app/purchase-raffle/index.html');
  show('Undo is 44px tall or more (was 34px)', px(rule(h, '.undo'), 'min-height') >= 44, px(rule(h, '.undo'), 'min-height'));
  var phoneIn = /@media\s*\(max-width:\s*640px\)\s*\{\s*input\[type=text\][^{}]*\{[^}]*font-size\s*:\s*(\d+)px/.exec(h);
  show('on a phone the text boxes are 16px so iOS does not zoom the page on focus (were 15px)', !!phoneIn && +phoneIn[1] >= 16, phoneIn && phoneIn[1]);
  // THE CASCADE (review r1): equal specificity, the LATER rule wins, so an override must come after the base rule it beats
  var baseInput = h.indexOf('textarea{width:100%;background:var(--ink-3)'), overInput = h.indexOf('textarea{font-size:16px}');
  show('the 16px phone rule comes AFTER the base input rule (15px) in the file, or it does nothing', baseInput > 0 && overInput > baseInput, [baseInput, overInput]);
  var baseStatV = h.indexOf('.stat .v{font-family'), baseStat = h.indexOf('.stat{background:var(--ink-3)'), overStat = h.indexOf('@media (max-width:360px){ .stat .v{font-size:19px}');
  show('the 320 count rule comes AFTER .stat and .stat .v (24px) in the file', baseStatV > 0 && baseStat > 0 && overStat > baseStatV && overStat > baseStat, [baseStat, baseStatV, overStat]);
  var small = /@media\s*\(max-width:\s*360px\)\s*\{[^@]*?\.stat \.v\s*\{[^}]*font-size\s*:\s*(\d+)px/.exec(h);
  // a stat box at 320 is (320 - 44 - 2*10) / 3 - 2*14 = 57px of text; a monospace digit is .6em, so "1,234" needs 5 * .6 * size
  show('at 320 wide a five character count (1,234) fits its box: font-size <= 57 / 3 = 19px', !!small && +small[1] <= 19, small && small[1]);
})();

print('2b. musical live (phone width) keeps the notch inset');
(function () {
  var h = readFile('venueplay/app/musical/host.html');
  show('body.vp-live .bar and .wrap (under 641px) pad by the safe-area insets, not a bare 16px', h.indexOf('body.vp-live .bar,body.vp-live .wrap{padding-left:max(16px,env(safe-area-inset-left') > h.indexOf('body.vp-live .wrap{padding:10px 16px 22px}') && h.indexOf('body.vp-live .wrap{padding:10px 16px 22px}') > 0 && /body\.vp-live \.bar,body\.vp-live \.wrap\{[^}]*padding-right:max\(16px,env\(safe-area-inset-right/.test(h));
})();

print('4. the lobby sign-up form');
(function () {
  var c = readFile('venueplay/app/vp-tonight.css');
  show('.vpt-sign button is 44px tall (was 40px)', px(rule(c, '.vpt-sign button'), 'min-height') >= 44, px(rule(c, '.vpt-sign button'), 'min-height'));
  show('.vpt-sign email box is 44px tall (about 36px)', px(rule(c, '.vpt-sign input[type=email]'), 'min-height') >= 44);
  // the tick rows get a 44px tap area (12 + line + 12 of padding) with NO growth of the lobby: the margins take the padding back (old margins: 6/0 and 10/0)
  function box(sel) { var r = rule(c, sel) || '', m = /margin:\s*(-?\d+)px 0 (-?\d+)px/.exec(r), p = /padding:\s*(\d+)px 0/.exec(r); return m && p ? [+m[1] + +p[1], +m[2] + +p[1], 2 * +p[1]] : null; }
  var b1 = box('.vpt-sign .tk'), b2 = box('.vpt-listform .tk');
  show('.vpt-sign tick row: 24px of padding for a 44px tap area, layout height unchanged (top 6, bottom 0)', !!b1 && b1[2] >= 24 && b1[0] === 6 && b1[1] === 0, b1);
  show('.vpt-listform tick row: same, layout unchanged (top 10, bottom 0)', !!b2 && b2[2] >= 24 && b2[0] === 10 && b2[1] === 0, b2);
  show('.vpt-listform email and mobile boxes are 44px tall', px(rule(c, '.vpt-listform input[type=email],.vpt-listform input[type=tel]'), 'min-height') >= 44);
})();

print('4b. the tick rows borrow tap area from their neighbours: nothing the tick overlaps may be under the tick (a tap that misses Sign me up must never tick the marketing consent)');
(function () {
  var c = readFile('venueplay/app/vp-tonight.css');
  function above(sel) { var r = rule(c, sel); return !!r && /position\s*:\s*relative/.test(r) && /z-index\s*:\s*[1-9]/.test(r); }
  // the sign-up form: the tick overlaps the email row above it (6px) and the error line below it (12px of its padding)
  show('sign-up: .row1 (email box and Sign me up) sits above the tick row', above('.vpt-sign .row1'));
  show('sign-up: the error line sits above the tick row', above('.vpt-sign .err'));
  // the list form: the tick overlaps the box above (2px) and the Join button and error line below
  show('list form: the email and mobile boxes sit above the tick row', above('.vpt-listform input[type=email],.vpt-listform input[type=tel]'));
  show('list form: Join the list sits above the tick row', above('.vpt-listform .go'));
  show('list form: the error line sits above the tick row', above('.vpt-listform .err'));
})();

print('5. Punters Reckon Send');
(function () {
  var j = readFile('venueplay/app/topanswers/pr-phone.js');
  var m = /\.prp button\{[^}]*?background:(#[0-9A-Fa-f]{6});color:(#[0-9A-Fa-f]{3,6})/.exec(j);
  function full(h) { return h.length === 4 ? '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h; }
  show('Send (16px bold) is 4.5:1 or more against its pink', !!m && ratio(m[1], full(m[2])) >= 4.5, m && ratio(m[1], full(m[2])));
})();

if (bad) throw new Error('phones320 layout: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
