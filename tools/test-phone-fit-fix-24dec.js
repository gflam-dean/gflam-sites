/* B2 PHONE FIT FIX (24 Dec 2026, R14): what the 320px measuring suite (tools/phone-fit-320-in-chrome.test.py, 23 Dec) proved.
     - the Help button under our logo (button#vphLink.vph-link, 52x24 on the bingo, musical and trivia phones) is at least 44px high:
       min-height:44px in the shared rule in vp-help.js (both copies), width, colour and place unchanged; 25 Dec: negative margins keep the footer its old height
     - nothing else overrides that min-height (the page rule, the join-screen rule in vp-phone.css)
     - the bingo ticket cells (9 columns, div.cc: 28x28 at 320, 34x34 at 375) are NOT changed: nine 44px cells cannot fit 320px, and a
       bigger invisible tap area would steal taps from the next number (see the report); the Chrome suite lists them as known, with the reason
     - the Chrome suite expects no Help finding (it is not in its known list)
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-phone-fit-fix-24dec.js */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); } }
function strip(s) { return s.replace(/\/\*[\s\S]*?\*\//g, ''); }

var A = readFile('venueplay/app/vp-help.js'), B = readFile('partyplay/lib/vp-help.js');
show('the two vp-help.js copies are byte-identical', A === B);
[['venueplay/app/vp-help.js', A], ['partyplay/lib/vp-help.js', B]].forEach(function (p) {
  var m = p[1].match(/"\.pfoot \.vph-foot\{[^"]*\}\.pfoot \.vph-link\{([^}]*)\}"/);
  var body = m ? m[1] : '';
  show(p[0] + ': the footer Help rule is found', !!m, body);
  show(p[0] + ': Help under the logo is at least 44px high (min-height:44px)', /(^|;)min-height:44px(;|$)/.test(body), body);
  show(p[0] + ': ...no width, no position change', !/width|position|display|float/.test(body), body);
  // 25 Dec 2026 (INBOX 1364): min-height:44px alone made the footer ~20px taller (the R14 Chrome step 0b went red: musical 375x667
  // card 679 tall, the bingo and trivia join screens 11 to 13px below the fold). The box keeps its 44px and the margins hand the
  // 19.8px back (-6.9 - 12.9), so the footer's layout height is the old 24.2px (13px x 1.4 line + 4 + 2 padding). The box sits 3px
  // lower than centred (padding 1/5 keeps the word where it was): centred, its top poked 2.8px into the bingo BINGO button above
  // (the bingo footer has 7.1px above Help and 13.1px below it); measured in Chrome at 320x568, 360x780, 375x667 and 375x812.
  show(p[0] + ': the footer Help rule is exactly the 44px box with the height handed back, inside the footer', body === 'padding:1px 12px 5px;min-height:44px;margin:-6.9px 0 -12.9px', body);
  var base = p[1].match(/"\.vph-link\{([^}]*)\}"/);
  show(p[0] + ': the base .vph-link rule is untouched (13px words, 8px 12px padding)', !!base && /font:600 13px\/1\.4/.test(base[1]) && /padding:8px 12px/.test(base[1]) && !/min-height/.test(base[1]), base && base[1]);
});

var PH = strip(readFile('venueplay/play.html')), PC = strip(readFile('venueplay/app/vp-phone.css'));
var plays = ['venueplay/play.html', 'venueplay/app/musical/play.html', 'venueplay/app/trivia/play.html'];
plays.forEach(function (f) {
  var s = strip(readFile(f)), re = /([^{}]*\.vph-link[^{}]*)\{([^}]*)\}/g, m, ok = true, seen = [];
  while ((m = re.exec(s))) { var mh = m[2].match(/min-height:\s*([0-9.]+)px/); if (mh && parseFloat(mh[1]) < 44) ok = false; seen.push(m[1].trim()); }
  show(f + ': no page rule sets Help shorter than 44px', ok, seen);
});
var mh = [], re2 = /([^{}]*\.vph-link[^{}]*)\{([^}]*)\}/g, m2;
while ((m2 = re2.exec(PC))) { var x = m2[2].match(/min-height:\s*([0-9.]+)px/); if (x) mh.push(parseFloat(x[1])); }
show('vp-phone.css: the join-screen Help rule is still 44px (nothing shorter)', mh.length > 0 && mh.every(function (v) { return v >= 44; }), mh);
show('vp-phone.css: the short join-screen Help rule (no padding, 44px of its own) zeroes the footer rule\'s -6.9/-12.9px margin, so that footer is unchanged', /body #vJoin:not\(\.hidden\) ~ \.pfoot \.vph-link\{[^}]*min-height:44px;min-width:44px;padding-top:0;padding-bottom:0;margin-top:0;margin-bottom:0\}/.test(PC));
show('play.html still gives the footer Help its padding rule (4px 12px 2px) and no shorter box', /\.pfoot \.vph-link\{padding:4px 12px 2px\}/.test(PH));

var CELL = strip(readFile('venueplay/play.html'));
show('bingo cells: no ::after / ::before tap area was added to .cc (it would steal taps from the next number)', !/\.cc(\.[a-z]+)*::(after|before)|\.cc:(after|before)/.test(CELL));
show('bingo cells: the 9-column grid and square cells are unchanged', /\.card9\{display:grid;grid-template-columns:repeat\(9,1fr\);gap:4px\}/.test(CELL) && /\.card9 \.cc\{aspect-ratio:1;/.test(CELL));

var T = readFile('tools/phone-fit-320-in-chrome.test.py');
show('the Chrome suite does not list Help (vphLink) as a known finding: it must now measure 44px', !/KNOWN\s*=\s*\{[^}]*vphLink/.test(T) && !/button#vphLink/.test(T));
show('the Chrome suite lists the bingo cells (div.cc) as a known finding, with a reason', /KNOWN\s*=\s*\{[\s\S]*?\('bingo-phone',\s*'TAP',\s*'div\.cc'\)\s*:\s*'[^']{40,}'/.test(T));
show('the Chrome suite matches a known finding by its first class (so div.cc.daub is the same cell)', /def is_known\(/.test(T));

show('the Chrome suite allows font-metric slack (0.3em) before a text box counts as clipped, so a tight line-height title is not a CLIP', /var slack=0\.3\*\(parseFloat\(cs\.fontSize\)/.test(T) && /tr\.bottom>pr\.bottom\+Math\.max\(1\.5,slack\)/.test(T) && /e\.scrollHeight>e\.clientHeight\+Math\.max\(1,slack\)/.test(T));
show('the Chrome suite skips the draw-look stage canvas (.vpds-stage), whose tickets and reels are masked by design', /closest\("#vpHelp,#vpHelpBtn,\.cfetti,#vpCfLayer,\.vpds-stage"\)/.test(T));

print('');
if (bad) print(bad + ' FAILED of ' + ran); else print('ALL ' + ran + ' CHECKS PASSED');
