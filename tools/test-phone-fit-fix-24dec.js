/* B2 PHONE FIT (24 Dec 2026, R14; R15 rows 881/882, 25 Dec): what the 320px measuring suite (tools/phone-fit-320-in-chrome.test.py, 23 Dec) proves.
     - R14 shipped Help at 52x24 (a 44px BOX made the one-screen footers 20px taller, and negative margins put it in the home-bar safe area).
       R15: Help keeps its 52x24 look and footer height but gets a REAL 44px tap target: an invisible ::after hit area (both vp-help.js
       copies, byte-identical), up 7px + min(12px, inset) and down 1px + max(0px, 12px - inset): never into env(safe-area-inset-bottom);
       on the bingo/musical card (#vCard) the top is capped at 7px (the BINGO button is 7.1px above). The short join screen's Help is a
       44px box already: its ::after is off there (vp-phone.css).
     - the phone menu button (button#menuBtn.menubtn) is 44x44 in CSS, but on the musical and trivia phones that CSS arrives in
       /app/vp-phone.css: before it loads the button measured 16x20 (never painted; the R14 gates sampled it on a slow load). R15: both
       pages size it 44x44 in their own head <style>, as the bingo phone always did.
     - the Chrome suite no longer lists Help or the menu button as KNOWN: it proves them. It counts a small control ONLY through a real
       ::after hit area (HIT): run here on a stand-in DOM: a 52x24 button with no hit area, a hidden / pointer-events:none / static-parent
       / too-small hit area, one that overlaps another control or one whose tap lands on a neighbour all FAIL.
     - the bingo ticket cells (9 columns, div.cc: 28x28 at 320, 34x34 at 375) are NOT changed and stay KNOWN, with the reason
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-phone-fit-fix-24dec.js */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); } }
function strip(s) { return s.replace(/\/\*[\s\S]*?\*\//g, ''); }

var A = readFile('venueplay/app/vp-help.js'), B = readFile('partyplay/lib/vp-help.js');
var AFTER = ".pfoot .vph-link::after{content:'';position:absolute;left:0;right:0;top:calc(-7px - min(12px, env(safe-area-inset-bottom, 0px)));bottom:calc(-1px - max(0px, 12px - env(safe-area-inset-bottom, 0px)))}";
show('the two vp-help.js copies are byte-identical', A === B);
[['venueplay/app/vp-help.js', A], ['partyplay/lib/vp-help.js', B]].forEach(function (p) {
  var m = p[1].match(/"\.pfoot \.vph-foot\{[^"]*\}\.pfoot \.vph-link\{([^}]*)\}"/);
  var body = m ? m[1] : '';
  show(p[0] + ': the footer Help rule is found', !!m, body);
  show(p[0] + ': the footer Help rule is origin/main\'s padding plus position:relative only (no 44px box, no margin: the footer keeps its height)', body === 'padding:4px 12px 2px;position:relative', body);
  show(p[0] + ': the footer Help ::after hit area is exactly the safe one (up 7px + min(12px, inset), down 1px + max(0px, 12px - inset))', p[1].indexOf('"' + AFTER + '"') >= 0);
  show(p[0] + ': ...it reaches below Help only by the part of the 12px padding the home bar does not take (never into the safe area)', /bottom:calc\(-1px - max\(0px, 12px - env\(safe-area-inset-bottom, 0px\)\)\)/.test(p[1]) && !/vph-link::after\{[^}]*bottom:-/.test(p[1]));
  show(p[0] + ': on the bingo/musical card the hit area\'s top is capped at 7px (the BINGO button sits 7.1px above)', p[1].indexOf('"#vCard:not(.hidden) ~ .pfoot .vph-link::after{top:-7px}"') >= 0);
  show(p[0] + ': the hit area takes taps (no pointer-events:none on it)', !/vph-link::after\{[^}]*pointer-events/.test(p[1]));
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
show('vp-phone.css: ...and on that join screen the ::after hit area is off (its box is 44px, the footer keeps 2px below it)', PC.indexOf('padding-top:0;padding-bottom:0}\n  body #vJoin:not(.hidden) ~ .pfoot .vph-link::after{content:none}') >= 0);
show('play.html still gives the footer Help its padding rule (4px 12px 2px) and no shorter box', /\.pfoot \.vph-link\{padding:4px 12px 2px\}/.test(PH));

['venueplay/app/musical/play.html', 'venueplay/app/trivia/play.html', 'venueplay/play.html'].forEach(function (f) {
  var s = readFile(f), head = s.slice(0, s.indexOf('id="menuBtn"')), st = head.match(/<style>[\s\S]*?<\/style>/g) || [], ok = false;
  st.forEach(function (x) { var c = strip(x); if (/\.menubtn\{[^}]*width:44px;height:44px/.test(c)) ok = true; });
  show(f + ': the menu button is 44x44 in the page\'s own <style>, before the button (not only in /app/vp-phone.css, which may arrive late)', ok);
});
show('vp-phone.css: the menu button rule is still 44x44', /\.menubtn\{[^}]*width:44px;height:44px/.test(PC));

var CELL = strip(readFile('venueplay/play.html'));
show('bingo cells: no ::after / ::before tap area was added to .cc (it would steal taps from the next number)', !/\.cc(\.[a-z]+)*::(after|before)|\.cc:(after|before)/.test(CELL));
show('bingo cells: the 9-column grid and square cells are unchanged', /\.card9\{display:grid;grid-template-columns:repeat\(9,1fr\);gap:4px\}/.test(CELL) && /\.card9 \.cc\{aspect-ratio:1;/.test(CELL));

var T = readFile('tools/phone-fit-320-in-chrome.test.py');
var KN = (T.match(/\nKNOWN = \{([\s\S]*?)\n\}/) || [])[1] || '';
show('the Chrome suite\'s KNOWN list is found', KN.length > 0);
show('the Chrome suite no longer lists Help (button#vphLink) as KNOWN on any page: it proves it', !/vphLink|vph-link|HELP_WHY/.test(KN), KN);
show('the Chrome suite no longer lists the menu button (button#menuBtn) as KNOWN on any page: it proves it', !/menuBtn|menubtn|MENU_WHY/.test(KN), KN);
show('the Chrome suite no longer defines the HELP_WHY / MENU_WHY reasons', !/^(HELP_WHY|MENU_WHY)\s*=/m.test(T));
show('the Chrome suite still MEASURES Help and the menu button: it does not skip #vphLink / .vph-link / .vph-foot / #menuBtn', !/closest\("[^"]*(vphLink|vph-link|vph-foot|menuBtn|menubtn)/.test(T) && !/(vphLink|menuBtn)[^\n]*continue/.test(T));
show('the Chrome suite lists the bingo cells (div.cc) as a known finding, with a reason', /KNOWN\s*=\s*\{[\s\S]*?\('bingo-phone',\s*'TAP',\s*'div\.cc'\)\s*:\s*'[^']{40,}'/.test(T));
show('the Chrome suite matches a known finding by its first class (so div.cc.daub is the same cell)', /def is_known\(/.test(T));
show('the Chrome suite allows font-metric slack (0.3em) before a text box counts as clipped, so a tight line-height title is not a CLIP', /var slack=0\.3\*\(parseFloat\(cs\.fontSize\)/.test(T) && /tr\.bottom>pr\.bottom\+Math\.max\(1\.5,slack\)/.test(T) && /e\.scrollHeight>e\.clientHeight\+Math\.max\(1,slack\)/.test(T));
show('the Chrome suite skips the draw-look stage canvas (.vpds-stage), whose tickets and reels are masked by design', /closest\("#vpHelp,#vpHelpBtn,\.cfetti,#vpCfLayer,\.vpds-stage"\)/.test(T));
show('the Chrome suite asks HIT for every control under 44px and reports it unless HIT says ok', /var hv=HIT\(e, r, cs\);\s*\n\s*if\(!hv\.ok\) out\.push\(\{kind:"TAP"/.test(T));

/* RUN the suite's own HIT on a stand-in DOM (the function text comes from the suite file, so a change there is tested here) */
var src = (T.match(/  var TAPS=[^\n]*\n  function HIT\(e, r, cs\)\{[\s\S]*?res\.ok=true; return res; \}/) || [''])[0];
show('the suite\'s HIT function is found', src.length > 0);
function rect(l, t, w, h) { return { left: l, top: t, right: l + w, bottom: t + h, width: w, height: h }; }
function run(o) {
  // o: {box, after (null or {top,bottom,left,right,...}), pos, others: [{rect}], efp: function(x,y)->'self'|'other'}
  var me = { id: 'me', contains: function (z) { return z === me; } };
  var others = (o.others || []).map(function (r) { return { r: r, contains: function () { return false; } }; });
  var CS = { position: o.pos || 'relative', borderTopWidth: '0px', borderBottomWidth: '0px', borderLeftWidth: '0px', borderRightWidth: '0px' };
  var A = o.after ? { content: '""', display: 'block', visibility: 'visible', pointerEvents: 'auto', position: 'absolute', top: '0px', bottom: '0px', left: '0px', right: '0px' } : { content: 'none', display: 'inline', visibility: 'visible', pointerEvents: 'auto', position: 'static', top: 'auto', bottom: 'auto', left: 'auto', right: 'auto' };
  if (o.after) for (var k in o.after) A[k] = o.after[k];
  var env = {
    getComputedStyle: function (e, ps) { return ps ? A : CS; },
    document: { querySelectorAll: function () { return others.map(function (x) { return { contains: x.contains, getBoundingClientRect: function () { return x.r; } }; }); },
                elementFromPoint: function (x, y) { return (o.efp ? o.efp(x, y) : 'self') === 'self' ? me : { tagName: 'BUTTON', id: 'nb', className: '' }; } },
    innerWidth: 320, innerHeight: 568,
    shown: function () { return true; },
    nm: function (e) { return (e.tagName || 'x').toLowerCase() + (e.id ? '#' + e.id : ''); }
  };
  var f = new Function('getComputedStyle', 'document', 'innerWidth', 'innerHeight', 'shown', 'nm', src + '\n return HIT;')(env.getComputedStyle, env.document, env.innerWidth, env.innerHeight, env.shown, env.nm);
  return f(me, o.box, CS);
}
var HB = rect(260, 530.7, 52.3, 24.2);    /* the footer Help at 320x568 */
var GOOD = { top: '-7px', bottom: '-13px' };
var r1 = run({ box: HB, after: null });
show('HIT: a 52x24 Help with NO ::after is still a TAP finding', !r1.ok && Math.round(r1.h) === 24, r1);
var r2 = run({ box: HB, after: GOOD });
show('HIT: the R15 hit area (7px up, 13px down) makes Help 52x44.2 and passes', r2.ok && Math.abs(r2.h - 44.2) < 0.05, r2);
show('HIT: a hit area 1px short (43.2px) fails', !run({ box: HB, after: { top: '-6px', bottom: '-13px' } }).ok);
show('HIT: a hit area with pointer-events:none fails', !run({ box: HB, after: { top: '-7px', bottom: '-13px', pointerEvents: 'none' } }).ok);
show('HIT: a hidden hit area (visibility:hidden or display:none) fails', !run({ box: HB, after: { top: '-7px', bottom: '-13px', visibility: 'hidden' } }).ok && !run({ box: HB, after: { top: '-7px', bottom: '-13px', display: 'none' } }).ok);
show('HIT: a hit area whose control is position:static (it is placed against some other box) fails', !run({ box: HB, after: GOOD, pos: 'static' }).ok);
show('HIT: a hit area with insets that are not px (auto) fails', !run({ box: HB, after: { top: 'auto', bottom: '-13px' } }).ok);
var BINGO = rect(16, 467.5, 288, 56.1);   /* bottom 523.6 = 7.1px above Help */
show('HIT: the R15 hit area does NOT overlap the BINGO button 7.1px above, and passes', run({ box: HB, after: GOOD, others: [BINGO] }).ok);
var r3 = run({ box: HB, after: { top: '-10px', bottom: '-10px' }, others: [BINGO] });
show('HIT: a hit area that reaches into the BINGO button (10px up) fails, naming the overlap', !r3.ok && /overlaps/.test(r3.why), r3);
var r4 = run({ box: HB, after: GOOD, efp: function (x, y) { return y < 531 ? 'other' : 'self'; } });
show('HIT: a hit area whose top edge tap lands on another control (it sits over the hit area) fails', !r4.ok && /lands on/.test(r4.why), r4);

print('');
if (bad) print(bad + ' FAILED of ' + ran); else print('ALL ' + ran + ' CHECKS PASSED');
