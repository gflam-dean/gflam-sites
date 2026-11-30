/* THE FINAL TRIVIA WALL: THE QUESTION ON THE RING'S CENTRE LINE (Dean, 5 Nov 2026).

   Dean's final layout (reports/fb-cover-6nov/layout/LAYOUT-FINAL.css, INBOX items 22 and 23):
     - the timer ring stays full size and moves up, so the gap from the venueplay logo to the ring equals the
       gap from the ring to the answers
     - the question, one, two or three lines, is vertically CENTRED on the ring's centre line
     - the answers sit at a fixed spot a normal gap under the ring, the same for every question
     - "Question N of 20" goes under the answers, on the right
     - the countdown and the reveal use identical positions; picture questions keep their own layout

   RUNS the shipped CSS rules and render code, lifted out of venueplay/app/trivia/screen.html:
     1. the four rules carry Dean's numbers, and skip the picture round
     2. the arithmetic they encode: the question's top is the ring's centre line, the answers clear the ring,
        "Question N of 20" clears the answers and stays on the wall
     3. a block model fed by those numbers: 1 to 4 lines centred on the ring, clear of the header and the answers
     4. the countdown and the reveal give the question the same box (same class, same layer type)

   The painted pixels (logo-to-ring gap, the visible ring, the text) are measured in Chrome by
   tools/trivia-question-space-in-chrome.test.py.
   Run: jsc tools/test-trivia-question-space.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + saw : '')); } }
function lift(text, name, label) {
  var i = text.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + label + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}

var SCREEN = readFile('venueplay/app/trivia/screen.html');
var STYLE = SCREEN.slice(SCREEN.indexOf('<style'), SCREEN.indexOf('</style>'));
if (STYLE.length < 1000) throw new Error('cannot find the <style> block in screen.html');
var CSS = STYLE.replace(/\/\*[\s\S]*?\*\//g, '');
/* The game's name (.toplbl, .tl-night) and the join layout moved into /app/vp-tvgame.js, shared with the musical bingo
   wall (feature/newlook-musical-5nov, merged on release/6nov): its CSS string is read too, AFTER the page's own rules,
   which come first and so still win a selector both have. */
var TVG = readFile('venueplay/app/vp-tvgame.js');
var TVG_CSS = (function () {   // the string lines straight after "var CSS =", up to the first line that is not one
  var lines = TVG.slice(TVG.indexOf('var CSS =') + 9).split('\n'), out = [];
  for (var i = 0; i < lines.length; i++) {
    var t = lines[i].trim(); if (!t) continue;
    var m = /^"((?:[^"\\]|\\.)*)"\s*(\+|;)?\s*$/.exec(t); if (!m) break;
    out.push(m[1].replace(/\\n/g, '\n').replace(/\\(.)/g, '$1'));
    if (m[2] !== '+') break;
  }
  return out.join('');
})();
if (TVG_CSS.indexOf('.toplbl{') < 0) throw new Error('cannot find the shared .toplbl rule in vp-tvgame.js');
CSS += '\n' + TVG_CSS;

/* The declarations of one CSS rule, by its exact selector (comments stripped; the selector must start a rule). */
function rule(sel) {
  var re = new RegExp('(^|[}\\n])\\s*' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}');
  var m = CSS.match(re);
  if (!m) throw new Error('cannot find the CSS rule "' + sel + '" in screen.html');
  var out = {};
  m[2].split(';').forEach(function (d) { var i = d.indexOf(':'); if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim(); });
  return out;
}
/* A length in cqw ("3.96cqw", "calc(3.96cqw * 1.12)") or a unitless number. Only digits, cqw and arithmetic are
   evaluated (this file's own regex guards the Function), anything else is NaN. */
function cqw(v) {
  if (v === undefined) return NaN;
  v = String(v).trim();
  var c = v.match(/^calc\((.*)\)$/); if (c) v = c[1];
  if (!/^[0-9.\scqw*+\-/()]+$/.test(v)) return NaN;
  try { return Number(new Function('return (' + v.replace(/cqw/g, '') + ');')()); } catch (e) { return NaN; }
}
function near(a, b, tol) { return Math.abs(a - b) < (tol || 0.001); }

var Q = rule('.qtext'), RW = rule('.ringwrap'), A = rule('.answers'), ANS = rule('.ans'), TL = rule('.toplbl'), TLN = rule('.toplbl .tl-night');
var FQ = rule('.layer.qgrid:not(.pic) .qfoot'), FT = rule('.layer.qgrid:not(.pic) .qtext'),
    FA = rule('.layer.qgrid:not(.pic) .answers'), FR = rule('.layer.qgrid:not(.pic) .qround');
var ringTop = cqw(FQ['top']), ringH = cqw(RW['height']), ringMid = ringTop + ringH / 2, ringBottom = ringTop + ringH;
var ansTop = cqw(FA['top']), cardH = cqw(ANS['height']), rowGap = cqw((A['gap'] || '').split(/\s+/)[0]);
var ansBottom = ansTop + 2 * cardH + rowGap;
var headerBottom = cqw(TL['top']) + cqw(TLN['font-size']) * 1.15;   // the TRIVIA line: Anton at its size, line-height 1.15

/* ======================================================================================= 1 */
print('1. the final layout rules carry Dean\'s numbers');
show('the ring moves up to 7.55cqw (145px on a 1920 set)', near(ringTop, 7.55), FQ['top']);
show('the ring stays full size (14.58cqw, 280px)', near(ringH, 14.58), RW['height']);
show('the question\'s top is the ring\'s centre line (14.84cqw)', near(cqw(FT['top']), ringMid, 0.006), FT['top'] + ' vs ' + ringMid);
show('and the question is pulled up by half its own height, so it is CENTRED on that line', /^translateY\(-50%\)$/.test(FT['transform'] || ''), FT['transform']);
show('the answers sit at a fixed 24.11cqw', near(ansTop, 24.11), FA['top']);
show('"Question N of 20" sits at 50.1cqw, right-aligned to the answers\' right edge',
  near(cqw(FR['top']), 50.1) && FR['text-align'] === 'right' && FR['right'] === A['right'] && FR['width'] === 'auto', JSON.stringify(FR));
show('all four rules skip the picture round (it keeps its own layout)',
  ['.qfoot', '.qtext', '.answers', '.qround'].every(function (s) { return CSS.indexOf('.layer.qgrid:not(.pic) ' + s + '{') >= 0; }));
show('the picture round\'s own rules are still there', CSS.indexOf('.layer.pic .qtext{font-size:2.5cqw;line-height:1.14}') >= 0 && CSS.indexOf('.layer.pic .answers{top:37.6cqw;') >= 0);
show('the mock-only rule that hid the counts did NOT come into the product', CSS.indexOf('.rcount,#tvAnsCount,#tvAnsOf,.cnt{display:none') < 0);
show('the countdown and the reveal both carry .qgrid, so the rules hold on both',
  SCREEN.indexOf('<div class="layer hidden qgrid" id="tvQ">') > 0 && SCREEN.indexOf('<div class="layer hidden qgrid" id="tvReveal">') > 0);

/* ======================================================================================= 2 */
print('2. what the numbers add up to');
var gapUnder = ansTop - ringBottom;
show('the answers clear the ring\'s box, a normal gap under it (about 2cqw)', gapUnder > 1.5 && gapUnder < 2.6, gapUnder);
show('"Question N of 20" sits under the answers', cqw(FR['top']) > ansBottom, cqw(FR['top']) + ' vs answers end ' + ansBottom);
show('and stays on a 16:9 wall (above 56.25cqw less its own line)', cqw(FR['top']) + 2 < 56.25, cqw(FR['top']));

/* ======================================================================================= 3 */
print('3. where the text lands (the block model, fed by the shipped numbers)');
function placed(lines, size, lineH) { var h = lines * size * lineH; return { top: ringMid - h / 2, bottom: ringMid + h / 2, mid: ringMid }; }
var base = cqw(Q['font-size']), baseLH = cqw(Q['line-height']);
var Lm = rule('.qtext.q-med'), Ll = rule('.qtext.q-long'), Le = rule('.qtext.q-epic');
[[1, base, baseLH, 'one short line'], [2, base, baseLH, 'two short lines'], [3, cqw(Ll['font-size']), cqw(Ll['line-height']), 'three long lines'],
 [4, cqw(Ll['font-size']), cqw(Ll['line-height']), 'four long lines (the library\'s longest, 188 characters)'],
 [4, cqw(Le['font-size']), cqw(Le['line-height']), 'four epic lines']].forEach(function (c) {
  var p = placed(c[0], c[1], c[2]);
  show(c[3] + ': centred on the ring, clear of the TRIVIA line and of the answers',
    near(p.mid, ringMid) && p.top > headerBottom && p.bottom < ansTop - 0.5, p.top.toFixed(2) + '..' + p.bottom.toFixed(2) + ' header ' + headerBottom.toFixed(2) + ' answers ' + ansTop);
});
show('a two-line medium question is centred on the same line', near(placed(2, cqw(Lm['font-size']), baseLH).mid, ringMid));

/* ======================================================================================= 4 */
print('4. the countdown and the reveal give the question the same box');
var qClass = new Function(lift(SCREEN, 'qClass', 'screen.html') + '\nreturn qClass;')();
var samples = ['Who wrote Hamlet?',
  'Which Australian band released the album "Back in Black" in 1980, and who was its new singer?',
  new Array(30).join('a long question about the history of the cricket '),
  new Array(10).join('words and more words ')];
samples.forEach(function (s) {
  show('"' + s.slice(0, 28) + '..." keeps the qtext box on both screens', /^qtext( |$)/.test(qClass(s)), qClass(s));
});
show('the countdown sets the box from the question text', SCREEN.indexOf('_qt.className = qClass(_q);') > 0);
show('the reveal sets the same box from the same text', SCREEN.indexOf('rq.className=qClass(curQ.text);') > 0);
show('both screens hold the question in a .qtext element',
  SCREEN.indexOf('<div class="qtext" id="tvQText">') > 0 && SCREEN.indexOf('<div class="qtext" id="tvRevQText">') > 0);

/* 5. THE NAME NEVER SITS ON THE WALL'S FIRST LINE (Monday real night, 30 Nov 2026, step 6: at a 1512x682 window
   "TRIVIA" overlapped the question's first line). RUNS the shipped /app/vp-tvgame.js (its alignTitles) against a
   small page model: the corner mark is placed on the WINDOW, the wall is moved and shrunk by /app/vp-fit.js
   (translateY then scale about its middle), and the name is a child of the wall. The geometry is what Chrome
   measured on the demo wall (the safe box, the mark, the fit's transform, the question's place); the painted
   overlap itself is measured in Chrome by tools/trivia-question-space-in-chrome.test.py. */
print('5. the game name never sits on the wall\'s first line, whatever the window\'s shape');
function tvModel(o) {   // o: W,H (window), fit {s,ty}, mark [l,t,r,b] screen, h (name box height), kids [{l,t,r,b,kids}] local,
                        // fitSelf (the layer is data-fit-self), hb (hosted-by: the name's screen top VPHostedBy.titleTop gives)
  var SB = { l: 0.05 * o.W, t: 0.05 * o.H, w: 0.9 * o.W, h: 0.9 * o.H }, cy = SB.t + SB.h / 2, cx = SB.l + SB.w / 2;
  var s = o.fit.s, ty = o.fit.ty;
  function scr(b) { return { left: cx + s * (SB.l + b.l - cx), right: cx + s * (SB.l + b.r - cx),
    top: cy + s * (SB.t + b.t - cy) + ty, bottom: cy + s * (SB.t + b.b - cy) + ty,
    width: s * (b.r - b.l), height: s * (b.b - b.t) }; }
  function el(box, kids) { var e = { box: box, children: kids || [], classList: { contains: function () { return false; } },
    style: {}, hasAttribute: function () { return false; }, getBoundingClientRect: function () { return scr(e.box); } };
    e.children.forEach(function (k) { k.parentNode = e; }); return e; }
  var lbl = el(null), night = el(null);
  function nameTop() { var t = parseFloat(lbl.style.top); return isFinite(t) ? t : 0.025 * SB.w; }
  lbl.box = { l: 0.2 * SB.w, r: 0.8 * SB.w, get t() { return nameTop(); }, get b() { return nameTop() + o.h; } };
  night.box = { l: 0.47 * SB.w, r: 0.53 * SB.w, get t() { return nameTop(); }, get b() { return nameTop() + o.h; } };
  lbl.offsetHeight = o.h; lbl.querySelector = function () { return night; };
  function build(k) { return el({ l: k.l * SB.w, r: k.r * SB.w, t: k.t, b: k.b }, (k.kids || []).map(build)); }
  var layer = el({ l: 0, r: SB.w, t: 0, b: SB.h }, [lbl].concat(o.kids.map(build)));
  layer.offsetWidth = SB.w;
  // what /app/vp-fit.js writes: a transform only when it moves the wall; nothing on a wall that already fits
  layer.style.transform = ((ty ? 'translateY(' + ty + 'px) ' : '') + (s < 1 ? 'scale(' + s + ')' : '')).replace(/\s+$/, '');
  layer.hasAttribute = function (a) { return a === 'data-fit-self' && !!o.fitSelf; };
  var mark = { getBoundingClientRect: function () { return { left: o.mark[0], top: o.mark[1], right: o.mark[2], bottom: o.mark[3], width: o.mark[2] - o.mark[0], height: o.mark[3] - o.mark[1] }; } };
  var doc = { getElementById: function () { return {}; }, createElement: function () { return {}; }, head: { appendChild: function () {} },
    querySelector: function (q) { return q === '.tv-corner svg' ? mark : (q === '.tv-corner' ? {} : null); },
    querySelectorAll: function (q) { return q === '.layer .toplbl' ? [lbl] : []; } };
  var win = { getComputedStyle: function () { return { display: 'block', visibility: 'visible', position: 'absolute' }; } };
  if (o.hb != null) win.VPHostedBy = { titleTop: function () { return o.hb; } };
  new Function('window', 'document', TVG)(win, doc);
  win.VPTvGame.alignTitles();
  var first = null, nl = night.getBoundingClientRect().left, nr = night.getBoundingClientRect().right;
  (function walk(e) { e.children.forEach(function (k) { if (k === lbl) return; var r = k.getBoundingClientRect();
    if (k.children.length && k.box.t < 0.025 * SB.w + o.h) return walk(k);
    if (r.right > nl && r.left < nr && (first === null || r.top < first)) first = r.top; }); })(layer);
  var nm = night.getBoundingClientRect(), markMid = (o.mark[1] + o.mark[3]) / 2, lt = scr(layer.box).top;
  return { name: nm, first: first, top: lbl.style.top, markMid: markMid,
    lineTop: Math.round(markMid - lt - o.h / 2) + 'px',          // where alignTitles puts the name with no cap (the logos' line)
    gapOver: first === null ? null : first - nm.bottom,           // painted gap from the name's bottom to the first line
    gapWant: s * 0.008 * SB.w, lt: lt };                          // the cap's gap (0.8% of the wall's width), on screen
}
// THE CAP BINDS EXACTLY (review, 30 Nov 2026: one-sided checks let a cap that throws the name to the top stay green):
// the name is either on the logos' line (no cap needed), or its bottom sits the cap's gap above the first line, never higher.
function capPlaced(m) { return m.top === m.lineTop || (m.gapOver !== null && Math.abs(m.gapOver - m.gapWant) <= 1.5); }
// The demo's longest question (four lines at the long size) and Monday's three-line one, in the wall's own pixels.
var QL = { l: 0.089, r: 0.74, t: 118, b: 282 }, ANSW = { l: 0.089, r: 0.911, t: 328, b: 670 };
var wideCases = [
  ['1512x682, the reveal (the fit lifts the wall 105px)', { W: 1512, H: 682, fit: { s: 1, ty: -105 }, mark: [1301, 78, 1420, 102], h: 41, kids: [QL, ANSW] }],
  ['1512x682, the countdown (lifted 79px, scaled 0.936)', { W: 1512, H: 682, fit: { s: 0.936, ty: -79 }, mark: [1301, 78, 1420, 102], h: 41, kids: [QL, ANSW] }],
  ['1600x600 (8:3), lifted 120px', { W: 1600, H: 600, fit: { s: 0.98, ty: -120 }, mark: [1380, 66, 1505, 92], h: 43, kids: [{ l: 0.089, r: 0.74, t: 124, b: 300 }, ANSW] }],
  ['2560x1080 (21:9), lifted 180px, scaled 0.8', { W: 2560, H: 1080, fit: { s: 0.8, ty: -180 }, mark: [2200, 100, 2400, 140], h: 70, kids: [{ l: 0.089, r: 0.74, t: 200, b: 470 }, ANSW] }]
];
wideCases.forEach(function (c) {
  var m = tvModel(c[1]);
  show(c[0] + ': the name\'s bottom is above the question\'s first line', m.first !== null && m.name.bottom <= m.first, [m.name.top, m.name.bottom, m.first]);
  show(c[0] + ': and no higher than it must be (the cap\'s gap exactly, in the wall\'s scale)', m.top !== m.lineTop && capPlaced(m), [m.top, m.lineTop, m.gapOver, m.gapWant]);
});
// A 16:9 set: the logo line is well clear of the question, so the name stays exactly on it (the 16:9 wall is unchanged).
var m169 = tvModel({ W: 1920, H: 1080, fit: { s: 1, ty: 0 }, mark: [1650, 88, 1800, 112], h: 52, kids: [{ l: 0.089, r: 0.74, t: 150, b: 330 }, ANSW] });
show('1920x1080: the name stays on the corner logos\' centre line, as before', Math.abs((m169.name.top + m169.name.bottom) / 2 - m169.markMid) <= 1 && m169.top === Math.round(100 - 54 - 26) + 'px', [m169.top, m169.name.top, m169.markMid]);
// THE RAFFLE LOOK ON 16:9 (review, 30 Nov 2026: the cap lifted RAFFLE 15px at 1920x1080 and 10px at 1280x720/1366x768).
// Its first box ("Prize 1 of 3") starts a few px inside the name's line box (line leading, the ink is clear): a wall the
// fit has NOT moved, or a data-fit-self layer even when it has, keeps the name exactly on the logos' line.
var PRIZE = { l: 0.3, r: 0.7, t: 100, b: 140 };   // starts under the name's band (2.5cqw + its height), so a cap that ran would count it
var mRaf = tvModel({ W: 1920, H: 1080, fit: { s: 1, ty: 0 }, mark: [1650, 122, 1800, 146], h: 52, kids: [PRIZE, ANSW] });
show('1920x1080, the raffle look (no fit transform): the name stays on the logos\' line, not lifted off it',
  mRaf.top === mRaf.lineTop && mRaf.gapOver !== null && mRaf.gapOver < mRaf.gapWant, [mRaf.top, mRaf.lineTop, mRaf.gapOver]);
var mSelf = tvModel({ W: 1512, H: 682, fit: { s: 0.95, ty: -30 }, fitSelf: true, mark: [1301, 78, 1420, 102], h: 41, kids: [{ l: 0.3, r: 0.7, t: 80, b: 110 }, ANSW] });
show('a data-fit-self layer (the raffle and members look) the fit has scaled: the name stays on the logos\' line',
  mSelf.top === mSelf.lineTop && mSelf.gapOver !== null && mSelf.gapOver < mSelf.gapWant, [mSelf.top, mSelf.lineTop, mSelf.gapOver]);
// HOSTED BY keeps its own band: the cap never runs, even on a lifted wall with the question close under it.
var mHb = tvModel({ W: 1512, H: 682, fit: { s: 1, ty: -105 }, hb: 70, mark: [1301, 78, 1420, 102], h: 41, kids: [QL, ANSW] });
show('hosted-by on a lifted wall: the name goes exactly where VPHostedBy.titleTop says (no cap)', mHb.top === Math.round(70 - mHb.lt) + 'px', [mHb.top, Math.round(70 - mHb.lt)]);
// ONLY THE NAME'S COLUMNS: a tall thing beside the name (here the left fifth of the wall, high up) never moves it.
var mSide = tvModel({ W: 1512, H: 682, fit: { s: 1, ty: -40 }, mark: [1301, 78, 1420, 102], h: 41,
  kids: [{ l: 0.02, r: 0.18, t: 80, b: 300 }, { l: 0.089, r: 0.74, t: 260, b: 330 }, ANSW] });
show('a lifted wall with a box only beside the name\'s columns: the name stays on the logos\' line', mSide.top === mSide.lineTop, [mSide.top, mSide.lineTop]);
// A whole-wall frame on a lifted wall (it starts at the wall's top): looked into, not counted, and its first line under
// the name is what the name clears.
var mFrame = tvModel({ W: 1512, H: 682, fit: { s: 1, ty: -60 }, mark: [1301, 78, 1420, 102], h: 41,
  kids: [{ l: 0, r: 1, t: 0, b: 614, kids: [{ l: 0.2, r: 0.8, t: 120, b: 350 }] }] });
show('a whole-wall frame under the name is looked into: the name clears the first line inside it by the gap, no higher',
  mFrame.first !== null && mFrame.name.bottom <= mFrame.first && mFrame.top !== mFrame.lineTop && capPlaced(mFrame), [mFrame.top, mFrame.lineTop, mFrame.gapOver, mFrame.gapWant]);
var mFrame2 = tvModel({ W: 1512, H: 682, fit: { s: 1, ty: -60 }, mark: [1301, 78, 1420, 102], h: 41,
  kids: [{ l: 0, r: 1, t: 0, b: 614, kids: [{ l: 0.2, r: 0.8, t: 200, b: 350 }] }] });
show('and with the frame\'s tickets well below, the name stays on the logos\' line above them',
  mFrame2.top === mFrame2.lineTop && mFrame2.first !== null && mFrame2.name.bottom <= mFrame2.first, [mFrame2.top, mFrame2.first]);

print('\n' + (bad ? ((ran - bad) + ' of ' + ran + ' checks passed') : ('ALL ' + ran + ' CHECKS PASSED')));
if (bad) throw new Error(bad + ' failed');
