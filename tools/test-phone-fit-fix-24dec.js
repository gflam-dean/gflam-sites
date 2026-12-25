/* B2 PHONE FIT (24 Dec 2026, R14; PLAN B 25 Dec, INBOX 1367): what the 320px measuring suite (tools/phone-fit-320-in-chrome.test.py, 23 Dec) proved.
     - 25 Dec: the 44px Help box (min-height:44px + negative margins) put Help into the home-bar safe area (safe-area-in-chrome red in
       R14 run 3) and a 44px box without them made the one-screen game footers 20px taller. R14 ships WITHOUT the Help 44px change:
       the footer Help rule in vp-help.js (both copies) and the short join-screen Help rule in vp-phone.css are byte-for-byte
       origin/main (dbbd9afd5); Help stays 52x24 under our logo
     - the Chrome suite still MEASURES Help and lists its 24px height as KNOWN on the three phones, with the reason (a follow-up job)
     - the bingo ticket cells (9 columns, div.cc: 28x28 at 320, 34x34 at 375) are NOT changed: nine 44px cells cannot fit 320px, and a
       bigger invisible tap area would steal taps from the next number (see the report); the Chrome suite lists them as known, with the reason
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
  show(p[0] + ': the footer Help rule is exactly origin/main\'s (padding 4px 12px 2px: no 44px box, no negative margin into the home-bar safe area)', body === 'padding:4px 12px 2px', body);
  show(p[0] + ': ...no min-height and no margin on the footer Help rule', !/min-height|margin/.test(body), body);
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
show('vp-phone.css: the short join-screen Help rule is exactly origin/main\'s (its own 44px centred box, no margin reset)', PC.indexOf('body #vJoin:not(.hidden) ~ .pfoot .vph-link{display:inline-flex;align-items:center;justify-content:center;font-size:14px;min-height:44px;min-width:44px;padding-top:0;padding-bottom:0}') >= 0 && !/\.pfoot \.vph-link\{[^}]*margin-(top|bottom):0/.test(PC));
show('play.html still gives the footer Help its padding rule (4px 12px 2px) and no shorter box', /\.pfoot \.vph-link\{padding:4px 12px 2px\}/.test(PH));

var CELL = strip(readFile('venueplay/play.html'));
show('bingo cells: no ::after / ::before tap area was added to .cc (it would steal taps from the next number)', !/\.cc(\.[a-z]+)*::(after|before)|\.cc:(after|before)/.test(CELL));
show('bingo cells: the 9-column grid and square cells are unchanged', /\.card9\{display:grid;grid-template-columns:repeat\(9,1fr\);gap:4px\}/.test(CELL) && /\.card9 \.cc\{aspect-ratio:1;/.test(CELL));

var T = readFile('tools/phone-fit-320-in-chrome.test.py');
var WHY = 'Help button 24px: the 44px target conflicts with the home-bar safe area and the one-screen game footers (R14 25 Dec); follow-up job';
show('the Chrome suite gives the Help reason word for word', T.indexOf("HELP_WHY = '" + WHY + "'") >= 0);
['musical-phone', 'bingo-phone', 'trivia-phone'].forEach(function (pg) {
  show('the Chrome suite lists Help (button#vphLink.vph-link) on ' + pg + ' as KNOWN with that reason', new RegExp("KNOWN\\s*=\\s*\\{[\\s\\S]*?\\('" + pg + "',\\s*'TAP',\\s*'button#vphLink\\.vph-link'\\)\\s*:\\s*HELP_WHY,[\\s\\S]*?\\n\\}").test(T));
});
show('the Chrome suite lists the musical phone menu button (button#menuBtn.menubtn, 16x19 at load) as KNOWN on musical-phone only, with a reason that says it is pre-existing (R14 INBOX 1371)', /MENU_WHY = '[^']*pre-existing[^']*'/.test(T) && /\('musical-phone',\s*'TAP',\s*'button#menuBtn\.menubtn'\)\s*:\s*MENU_WHY/.test(T) && !/\('(bingo|trivia)-phone',\s*'TAP',\s*'button#menuBtn/.test(T));
show('the Chrome suite still MEASURES Help: it does not skip #vphLink / .vph-link / .vph-foot', !/closest\("[^"]*(vphLink|vph-link|vph-foot)/.test(T) && !/vphLink[^\n]*continue/.test(T));
show('the Chrome suite lists the bingo cells (div.cc) as a known finding, with a reason', /KNOWN\s*=\s*\{[\s\S]*?\('bingo-phone',\s*'TAP',\s*'div\.cc'\)\s*:\s*'[^']{40,}'/.test(T));
show('the Chrome suite matches a known finding by its first class (so div.cc.daub is the same cell)', /def is_known\(/.test(T));

show('the Chrome suite allows font-metric slack (0.3em) before a text box counts as clipped, so a tight line-height title is not a CLIP', /var slack=0\.3\*\(parseFloat\(cs\.fontSize\)/.test(T) && /tr\.bottom>pr\.bottom\+Math\.max\(1\.5,slack\)/.test(T) && /e\.scrollHeight>e\.clientHeight\+Math\.max\(1,slack\)/.test(T));
show('the Chrome suite skips the draw-look stage canvas (.vpds-stage), whose tickets and reels are masked by design', /closest\("#vpHelp,#vpHelpBtn,\.cfetti,#vpCfLayer,\.vpds-stage"\)/.test(T));

print('');
if (bad) print(bad + ' FAILED of ' + ran); else print('ALL ' + ran + ' CHECKS PASSED');
