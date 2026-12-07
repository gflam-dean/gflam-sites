/* THE COASTER TRIVIA PHONE: EVERY NEW STEP STARTS AT THE TOP (main 1204, Mon 7 Dec 2026).

   venueplay/live-here-now.html (Coaster Trivia, the QR on the coaster) has the same CSS as the trivia, bingo and musical
   phones: html,body{height:100%;overflow-x:clip} then body{overflow-x:hidden}. The BODY is the scroll box, so
   window.scrollTo(0,0), all its view() (the step change) and toMyRow() (the score after the podium) used to do, did nothing:
   a new step (name, where, the round, the score, failed) opened wherever the last one was scrolled.

   The fix: the trivia/bingo/musical toTop() byte for byte, called by view() on every step and by toMyRow() for the score.
   This RUNS the page's own view(), toTop() and toMyRow() against a fake document with a REAL body: its own scrollTop, clamped
   to 0..scrollHeight-clientHeight like a browser, and a window that cannot scroll at all when the body is the scroller.

   Run from the repo root:  jsc tools/test-coaster-phone-top-7dec.js
*/
var PAGE = readFile('venueplay/live-here-now.html');
var BINGO = readFile('venueplay/play.html');
var TRIVIA = readFile('venueplay/app/trivia/play.html');
function liftFrom(text, name) {
  var i = text.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' - a test that cannot find its subject cannot fail');
  if (text.indexOf('function ' + name + '(', i + 1) >= 0) throw new Error(name + ' is defined twice - which one runs?');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}
var ran = 0, bad = 0;
function ok(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (c || !extra ? '' : '   saw: ' + extra)); if (!c) bad++; }

var STEPS = ['vName', 'vWhere', 'vPlay', 'score', 'failed'];
/* A phone. opts.scroller: 'body' (the real page) or 'window'. opts.code: replace the page's code (for "this check can fail"). */
function makePhone(opts) {
  opts = opts || {};
  var els = {}, calls = [];
  function mk(id) { return { id: id, tagName: 'DIV', hidden: true, kids: [], contains: function (n) { return this.kids.indexOf(n) >= 0; } }; }
  var $ = function (id) { return els[id] || (els[id] = mk(id)); };
  var bodyMode = (opts.scroller || 'body') === 'body';
  // a 390x761 phone: body scrollHeight 1061, clientHeight 761, so the body can scroll 300px
  var bodyMax = bodyMode ? 300 : 0, winMax = bodyMode ? 0 : 300;
  function clamp(n, max) { n = Number(n) || 0; return n < 0 ? 0 : (n > max ? max : n); }
  var by = 0, y = 0, attrs = {};
  var body = { tagName: 'BODY', scrollHeight: bodyMode ? 1061 : 761, clientHeight: 761,
    get scrollTop() { return by; }, set scrollTop(n) { calls.push('body=' + n); by = clamp(n, bodyMax); },
    setAttribute: function (k, v) { attrs[k] = v; } };
  var html = { tagName: 'HTML', get scrollTop() { return y; }, set scrollTop(n) { calls.push('html=' + n); y = clamp(n, winMax); } };
  var document = { activeElement: null, scrollingElement: html, documentElement: html, body: body };
  var window = { get pageYOffset() { return y; },
    scrollTo: function (a, b) {
      if (typeof a === 'object') { if (opts.oldSafari) throw new TypeError('not a number'); calls.push(JSON.stringify(a)); y = clamp(a.top, winMax); }
      else { calls.push(a + ',' + b); y = clamp(b, winMax); } } };
  window.VPPhoneAd = null;
  eval('var VIEWS=' + JSON.stringify(STEPS) + ';' +
       (opts.code || (liftFrom(PAGE, 'view') + liftFrom(PAGE, 'toTop') + liftFrom(PAGE, 'toMyRow') + liftFrom(PAGE, 'failed'))));
  return { view: view, toMyRow: toMyRow, failed: failed, $: $, calls: calls, doc: document, attrs: attrs,
    by: function () { return by; }, y: function () { return y; },
    scrollBody: function (n) { by = clamp(n, bodyMax); }, scrollWin: function (n) { y = clamp(n, winMax); } };
}
function only(p, id) { return STEPS.every(function (v) { return p.$(v).hidden === (v !== id); }); }

print('COASTER TRIVIA: THE BODY IS THE SCROLL BOX (window.scrollTo does nothing); every new step starts at the top');
var g = makePhone(); g.scrollBody(5000); g.scrollWin(120);
ok('the fake body is real: scrolled as far as it goes it stops at 300 (1061 - 761), and the window cannot move', g.by() === 300 && g.y() === 0, g.by() + ',' + g.y());

var a = makePhone(); a.view('vName'); a.scrollBody(120); var before = a.calls.length; a.view('vWhere');
ok('the name step scrolled 120px in the body, then "where are you": the body is at 0', a.by() === 0, a.by() + ' ' + JSON.stringify(a.calls));
ok('and it is put back at once (body.scrollTop=0, never a smooth scroll)', a.calls.slice(before).indexOf('body=0') >= 0 && !/smooth/.test(a.calls.join()), JSON.stringify(a.calls));
ok('and "where" is the only step showing, data-view says so', only(a, 'vWhere') && a.attrs['data-view'] === 'vWhere', JSON.stringify(a.attrs));

var b = makePhone(); b.view('vWhere'); b.scrollBody(200); b.view('vName');
ok('"where" scrolled 200 (a long venue list), then the name and details step: starts at the top', b.by() === 0, b.by());
b.scrollBody(120); b.view('vPlay');
ok('the details step scrolled, then the round: the first question starts at the top', b.by() === 0 && only(b, 'vPlay'), b.by());
b.scrollBody(120); b.view('score');
ok('the round scrolled, then the score: the result hero starts at the top', b.by() === 0 && only(b, 'score'), b.by());

var s = makePhone(); s.view('score'); s.scrollBody(150); before = s.calls.length; s.toMyRow();
ok('toMyRow() (after the top-three podium) on a score scrolled 150: back at the top, the body reset', s.by() === 0 && s.calls.slice(before).indexOf('body=0') >= 0, s.by() + ' ' + JSON.stringify(s.calls.slice(before)));
before = s.calls.length; s.toMyRow();
ok('toMyRow() with nothing scrolled: no call at all', s.calls.length === before, JSON.stringify(s.calls.slice(before)));

var x = makePhone(); x.view('vPlay'); x.scrollBody(120); x.failed();
ok('the round scrolled, then "failed" (the round could not start): starts at the top', x.by() === 0 && only(x, 'failed'), x.by());

var w = makePhone({ scroller: 'window' }); w.view('vName'); w.scrollWin(120); w.view('vWhere');
ok('only the window scrolled (a browser where the window is the scroller): still back at the top, the body never touched',
   w.y() === 0 && w.by() === 0 && w.calls.indexOf('body=0') < 0 && /"behavior":"instant"/.test(w.calls.join()), JSON.stringify(w.calls));
var o = makePhone({ scroller: 'window', oldSafari: true }); o.view('vName'); o.scrollWin(120); o.view('vWhere');
ok('an older iPhone that refuses scrollTo({...}) still goes to the top (scrollTo(0,0))', o.y() === 0 && o.calls.join() === '0,0', JSON.stringify(o.calls));

var f = makePhone(); var box = { tagName: 'INPUT' }; f.$('vName').kids.push(box);
f.view('vName'); f.doc.activeElement = box; f.scrollBody(120); before = f.calls.length; f.view('vName');
ok('someone typing their name on the name step, scrolled 120, and the step is shown again: left alone, no call', f.by() === 120 && f.calls.length === before, f.by() + ' ' + JSON.stringify(f.calls.slice(before)));
f.view('vPlay');
ok('a box left focused on the name step does not hold the round down', f.by() === 0, f.by());

var z = makePhone(); STEPS.forEach(function (v) { z.view(v); }); z.toMyRow();
ok('nothing scrolled anywhere (window, html and body at 0): no call at all on any step', z.calls.length === 0, JSON.stringify(z.calls));

/* THIS CHECK CAN FAIL: the page before the fix (view() and toMyRow() calling only window.scrollTo(0,0)). */
var oldView = liftFrom(PAGE, 'view').replace('    toTop(id);\n', '    try { window.scrollTo(0, 0); } catch (e) {}\n');
var oldCode = oldView + 'function toMyRow() { try { window.scrollTo(0, 0); } catch (e) {} }\n' + liftFrom(PAGE, 'failed');
ok('the stand-in for the old page really is the old view() (window.scrollTo, no toTop)', oldView.indexOf('toTop') < 0 && oldView.indexOf('window.scrollTo(0, 0)') > 0, oldView);
var h = makePhone({ code: oldCode }); h.view('vName'); h.scrollBody(120); h.view('vWhere'); var seen = [h.by()]; h.view('score'); h.toMyRow(); seen.push(h.by());
ok('this check can fail: the old page (window.scrollTo only) leaves the body at 120 on "where" and on the score',
   seen.join() === '120,120' && h.calls.indexOf('body=0') < 0, seen.join() + ' ' + JSON.stringify(h.calls));

print('COASTER TRIVIA: THE SOURCE');
var viewSrc = liftFrom(PAGE, 'view');
ok('view() calls toTop(id) once, after the steps are switched', (viewSrc.match(/toTop\(id\);/g) || []).length === 1 && viewSrc.indexOf('toTop(id)') > viewSrc.indexOf('VIEWS.forEach'), viewSrc);
ok('toMyRow() is toTop on the score step', /function toMyRow\(\) \{ toTop\('score'\); \}/.test(PAGE), liftFrom(PAGE, 'toMyRow'));
var tt = liftFrom(PAGE, 'toTop'), ti = PAGE.indexOf(tt), stray = [], re = /scrollTo\(|scrollTop\s*=(?!=)/g, mm;
while ((mm = re.exec(PAGE))) { if (mm.index < ti || mm.index > ti + tt.length) { var ln = PAGE.slice(0, mm.index).split('\n').length, line = PAGE.split('\n')[ln - 1]; if (!/^\s*(\/\*|\*|\/\/)/.test(line) && !/^\s+as on the trivia/.test(line)) stray.push(ln); } }
ok('nothing outside toTop() scrolls the page (no window.scrollTo or scrollTop= left elsewhere)', stray.length === 0, stray.join());
ok('toTop() is the trivia and bingo phones\' one byte for byte', tt === liftFrom(TRIVIA, 'toTop') && tt === liftFrom(BINGO, 'toTop'));

print('');
print(bad ? (bad + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
