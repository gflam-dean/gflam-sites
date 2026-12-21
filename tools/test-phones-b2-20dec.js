/* PHONES B2 SHOULDS, BY DESK STATIC ANALYSIS (20 Dec 2026, builds/full-audit-20dec/b2-phones-static-audit-r1.md findings 2, 4, 5).
   No browser. Order matters: at equal specificity the LATER rule wins, so each override must sit AFTER the base rule it beats.
     2. Console text boxes and selects were 14px: iOS zooms the page on focus under 16px (raffle, members, musical hosts).
     4. Purchase-raffle staff tabs need about 297px at 320 against 276: slimmer at 340 and under. Landscape: the tab stays 34px (the keypad budget at 844x390), Look up lifts 40 to 44.
     5. The menu sheet (86vh) and Songs played sheet (82vh): vh is the largest viewport on iOS; dvh follows the visible one. vh stays first as the fallback.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-phones-b2-20dec.js */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); } }

print('2. console text boxes and selects are 16px on a phone, after the 14px base rule');
[['raffle', 'select,input[type=text],input[type=number]'], ['members', 'select,input[type=text],input[type=number]'], ['musical', 'select,input[type=text]']].forEach(function (g) {
  var h = readFile('venueplay/app/' + g[0] + '/host.html');
  var base = h.indexOf('  ' + g[1] + '{width:100%;background:var(--ink-3)');
  var over = h.indexOf('@media (max-width:640px){ ' + g[1] + '{font-size:16px} }');
  show(g[0] + ' host: the 14px base box rule exists', base > 0, base);
  show(g[0] + ' host: a (max-width:640px) rule sets those boxes to 16px', over > 0, over);
  show(g[0] + ' host: the 16px rule comes AFTER the 14px base rule (or it does nothing)', base > 0 && over > base, [base, over]);
});
(function () {
  var h = readFile('venueplay/app/members/host.html');
  var base = h.indexOf('.field input[type=date]{-webkit-appearance:none'), over = h.indexOf('@media (max-width:640px){ .field input[type=date]{font-size:16px} }');
  show('members host: the date box is 16px on a phone, after its own rule', base > 0 && over > base, [base, over]);
})();

print('4. purchase raffle staff page: all four tabs fit at 320, landscape controls reach 44px');
(function () {
  var h = readFile('venueplay/app/purchase-raffle/index.html');
  var base = h.indexOf('.tabs button{flex:1;min-width:max-content;padding:10px 14px'), m400 = h.indexOf('@media (max-width:400px){ .tabs{gap:3px;padding:4px} .tabs button{padding:10px 9px} }');
  var m = /@media \(max-width:340px\)\{ \.tabs\{gap:(\d+)px\} \.tabs button\{padding:10px (\d+)px;font-size:(\d+(?:\.\d+)?)px\} \}/.exec(h);
  var at = m ? h.indexOf(m[0]) : -1;
  show('a (max-width:340px) tab rule exists', !!m);
  show('it comes AFTER the base tab rule and the 400px rule it refines', base > 0 && m400 > base && at > m400, [base, m400, at]);
  // strip need at 320: text 206px at 13.5px (7.4px a char, audit estimate) scaled to the new size, + 4 sides, + gaps, + strip padding 8 + border 2; room is 320 - 44 = 276
  if (m) {
    var gap = +m[1], pad = +m[2], fs = +m[3], need = 206 * fs / 13.5 + 8 * pad + 3 * gap + 8 + 2;
    show('the four tabs need <= 276px at 320 (needs ' + Math.round(need) + ')', need <= 276, need);
    show('the shortest tab (Draw, 31px of text at 13.5) is still 44px wide: text + 2 x padding', 31 * fs / 13.5 + 2 * pad >= 43.5, 31 * fs / 13.5 + 2 * pad);
    show('the text stays 13px or more', fs >= 13, fs);
  }
  show('tabs keep overflow-x:auto so a wider label can still be scrolled to', /\.tabs\{[^}]*overflow-x:auto/.test(h));
  var ls = h.indexOf('@media (orientation:landscape) and (max-height:500px){');
  var tl = /\.tabs button\{min-height:(\d+)px;padding:5px 12px\}/.exec(h.slice(ls)), lk = /#stepPhone \.addrow \.lookbtn\{grid-area:look;min-height:(\d+)px/.exec(h.slice(ls));
  show('landscape: the tabs STAY 34px tall (44 pushed the keypad bottom to 375 at 844x390, limit 369: purchase-raffle-in-chrome keypad budget)', !!tl && +tl[1] === 34, tl && tl[1]);
  show('landscape: Look up is 44px tall or more (was 40)', !!lk && +lk[1] >= 44, lk && lk[1]);
})();

print('5. the two bottom sheets follow the visible height (dvh) with a vh fallback first');
(function () {
  var c = readFile('venueplay/app/vp-phone.css'), p = readFile('venueplay/app/musical/play.html');
  var a = c.indexOf('.vp-menu .vp-sheet{'), ar = a < 0 ? '' : c.slice(a, c.indexOf('}', a));
  show('menu sheet: max-height:86vh then max-height:86dvh, in that order', /max-height:86vh;max-height:86dvh/.test(ar), ar.slice(0, 120));
  var b = p.indexOf('  .sheet{width:100%'), br = b < 0 ? '' : p.slice(b, p.indexOf('}', b));
  show('Songs played sheet: max-height:82vh then max-height:82dvh, in that order', /max-height:82vh;max-height:82dvh/.test(br), br.slice(0, 120));
  show('menu sheet: the vh line is FIRST (an old browser drops dvh and keeps vh)', ar.indexOf('86vh') > 0 && ar.indexOf('86vh') < ar.indexOf('86dvh'));
  show('Songs played sheet: the vh line is FIRST', br.indexOf('82vh') > 0 && br.indexOf('82vh') < br.indexOf('82dvh'));
})();

if (bad) throw new Error('phones b2: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
