/* THE BINGO AND MUSICAL BINGO PHONES: THE TOP OF EVERY NEW SCREEN IS NEVER UNDER THE HEADER (main 1203 (c), Mon 7 Dec 2026).

   The same fault, and the same fix, as the trivia phone (trial-merge 5k cfb932aa0, tools/test-trivia-live-fixes-6nov.js):
   venueplay/play.html (the bingo phone, lines 39-42) and venueplay/app/musical/play.html (lines 27-30) both have
   html,body{height:100%;overflow-x:clip} then body{overflow-x:hidden}. html's overflow-x:clip keeps the root's overflow for the
   viewport, body's overflow is not passed up, its overflow-y computes to auto and, at height:100%, the BODY is the scroll box
   (proven in Chrome for trivia on 5i, builds/results/trial5ichrome-7dec.md). window.scrollTo does nothing there.

   This RUNS each page's own toTop() and show(), and its own "started" (new game) branch, against a fake document with a REAL
   body: its own scrollTop, clamped to 0..scrollHeight-clientHeight like a browser, and a window that cannot scroll at all when
   the body is the scroller. A SCREEN CHANGE is: show() with a different screen, or the first screen after a new game. A new
   ball / a new song (show("vCard") again), a stage won or a carry-on on the same card, the paper notice standing: NOT a change.

   Run from the repo root:  jsc tools/test-phones-backtotop-7dec.js
*/
var BINGO = readFile('venueplay/play.html');
var MUSICAL = readFile('venueplay/app/musical/play.html');
function liftFrom(text, name) {
  var i = text.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' - a test that cannot find its subject cannot fail');
  if (text.indexOf('function ' + name + '(', i + 1) >= 0) throw new Error(name + ' is defined twice - which one runs?');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}
/* The body of the page's own else if(m.t==="<t>"){ ... } branch, brace-matched. */
function liftBranch(text, t) {
  var key = 'else if(m.t==="' + t + '"){', i = text.indexOf(key);
  if (i < 0) throw new Error('cannot find the "' + t + '" branch - a test that cannot find its subject cannot fail');
  if (text.indexOf(key, i + 1) >= 0) throw new Error('two "' + t + '" branches - which one runs?');
  var s = i + key.length - 1, d = 0, k = s;
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(s + 1, k - 1);
}
function liftStarted(text) { return liftBranch(text, 'started'); }
var ran = 0, bad = 0;
function ok(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (c || !extra ? '' : '   saw: ' + extra)); if (!c) bad++; }

/* A phone. opts.scroller: 'body' (the real pages: the window cannot move) or 'window' (a browser where the window scrolls:
   the body cannot). opts.code: replace the page's toTop()+show() (for the "this check can fail" case). */
function makePhone(PAGE, VIEWS, opts) {
  opts = opts || {};
  var els = {}, calls = [];
  function mk(id) { var cls = { hidden: 1 }; return { id: id, tagName: 'DIV', kids: [], style: {}, contains: function (n) { return this.kids.indexOf(n) >= 0; },
    classList: { toggle: function (c, on) { if (on) cls[c] = 1; else delete cls[c]; }, contains: function (c) { return !!cls[c]; }, add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; } } }; }
  function $(id) { return els[id] || (els[id] = mk(id)); }
  var bodyMode = (opts.scroller || 'body') === 'body';
  // the real page at 390x761: body scrollHeight 1061, clientHeight 761 (Chrome probe on 5i), so it can scroll 300px
  var bodyMax = bodyMode ? 1061 - 761 : 0, winMax = bodyMode ? 0 : 300;
  function clamp(n, max) { n = Number(n) || 0; return n < 0 ? 0 : (n > max ? max : n); }
  var by = 0, y = 0, bodyCls = {};
  var body = { tagName: 'BODY', scrollHeight: bodyMode ? 1061 : 761, clientHeight: 761,
    get scrollTop() { return by; }, set scrollTop(n) { calls.push('body=' + n); by = clamp(n, bodyMax); },
    classList: { toggle: function (c, on) { if (on) bodyCls[c] = 1; else delete bodyCls[c]; }, contains: function (c) { return !!bodyCls[c]; } } };
  // html: the scrollingElement. With the body as the scroller it can never scroll (its scrollTop is the window's, always 0).
  var html = { tagName: 'HTML', get scrollTop() { return y; }, set scrollTop(n) { calls.push('html=' + n); y = clamp(n, winMax); } };
  var document = { activeElement: null, scrollingElement: html, documentElement: html, body: body };
  var window = { get pageYOffset() { return y; },
    scrollTo: function (a, b) {
      if (typeof a === 'object') { if (opts.oldSafari) throw new TypeError('not a number'); calls.push(JSON.stringify(a)); y = clamp(a.top, winMax); }
      else { calls.push(a + ',' + b); y = clamp(b, winMax); } } };
  window.VPPhoneAd = null;
  var VPPhoneAd = null, _paper = !!opts.paper;
  function frame() {} function sizeNowStart() {} function fitTickets() {} function paintRow2() {}
  var P = {}, route = function () { routed.push(1); };
  var routed = [];
  eval('var VIEWS=' + JSON.stringify(VIEWS) + ';' + (opts.code || (liftFrom(PAGE, 'toTop') + liftFrom(PAGE, 'show'))) + ';var shownView="";');
  /* the page's own "started" branch, with stand-ins for what it calls; route() puts a joined phone on its (new) card and a
     phone that has not joined on the join form, as the pages' own route() does (play.html route, musical route) */
  var startedSrc = liftStarted(PAGE);
  function started(m, notJoined) {
    var _endLeaveT = null, _celebrated = false;
    function clearTimeout() {} function hideBingoNote() {} function noPrize(p) { return p; } function clearWin() {} function clearStage() {}
    function clearDaubs() {} function fetchCard() { show('vCard'); }
    function checkStaleJoin() { return { then: function (f) { f(); } }; }
    P.joined = !notJoined; P.cards = P.cards || []; P.dealSeq = 0;
    var route = function () { show(P.joined ? 'vCard' : 'vJoin'); };
    eval(startedSrc);
  }
  /* The page's own in-play branches (bingo: ball, winner with cont; musical: played, carryon), run on a JOINED phone that is
     on its card, with stand-ins for everything they call. None of them may move the page. */
  function inPlay(t, m) {
    var src = liftBranch(PAGE, t), _celebrated = false;
    function noPrize(p) { return p; } function clearWin() {} function cleanCalled(a) { return a; } function releaseClaim() {}
    function autoDaub() {} function renderCards() {} function renderCard() {} function renderStageWin() {} function askPin() {}
    function celebrateStage() {} function celebrate() {} function saveStage() {} function saveWin() {} function closePlayedSheet() {}
    function flashPrizeStrip() {} function renderPlayedSheet() {} function hideBingoNote() {} function paintPlayedSub() {} function fetchCard() { show('vCard'); }   // paintPlayedSub: the songs strip's 'N played' redraw (3782fe2e6)
    function patName(p, d) { return p || d; } function esc(x) { return String(x); }
    var route = function () { show(P.joined ? 'vCard' : 'vJoin'); };
    P.joined = true; P.won = false; P.ended = false; P.pid = 'me'; P.called = P.called || []; P.cards = [{ daubs: {} }];
    P.cells = [1]; P.stageWins = []; P.played = []; P.playedIds = [];
    eval(src);
  }
  return { show: show, started: started, inPlay: inPlay, view: function () { return shownView; }, $: $, calls: calls, doc: document,
    by: function () { return by; }, y: function () { return y; },
    scrollBody: function (n) { by = clamp(n, bodyMax); }, scrollWin: function (n) { y = clamp(n, winMax); },
    paper: function (on) { _paper = on; } };
}

function suite(name, PAGE, VIEWS) {
  print(name + ': THE BODY IS THE SCROLL BOX (window.scrollTo does nothing); every new screen starts at the top');
  var g = makePhone(PAGE, VIEWS); g.scrollBody(5000); g.scrollWin(120);
  ok(name + ': the fake body is real: scrolled as far as it goes it stops at 300 (1061 - 761), and the window cannot move',
     g.by() === 300 && g.y() === 0, g.by() + ',' + g.y());

  var a = makePhone(PAGE, VIEWS); a.show('vJoin'); a.scrollBody(120); var before = a.calls.length; a.show('vWait');
  ok(name + ': the join screen scrolled 120px in the body, then the lobby: the body is at 0', a.by() === 0, a.by() + ' ' + JSON.stringify(a.calls));
  ok(name + ': and it is put back at once (body.scrollTop=0, never a smooth scroll)', a.calls.slice(before).indexOf('body=0') >= 0 && !/smooth/.test(a.calls.join()), JSON.stringify(a.calls));
  ok(name + ': and the lobby is the only screen showing', !a.$('vWait').classList.contains('hidden') && a.$('vJoin').classList.contains('hidden') && a.$('vCard').classList.contains('hidden'));

  var c = makePhone(PAGE, VIEWS); c.show('vWait'); c.scrollBody(120); c.show('vCard');
  ok(name + ': the lobby scrolled, then the card: the card starts at the top', c.by() === 0, c.by());
  c.scrollBody(120); before = c.calls.length; c.show('vCard'); c.show('vCard');
  ok(name + ': the SAME screen painted again (a new ' + (name === 'bingo' ? 'ball' : 'song') + ' on the card) is left where the player scrolled it, no call at all',
     c.by() === 120 && c.calls.length === before, c.by() + ' ' + JSON.stringify(c.calls.slice(before)));
  c.show('vWon');
  ok(name + ': then the win screen: back at the top', c.by() === 0, c.by());

  var n = makePhone(PAGE, VIEWS); n.show('vCard'); n.scrollBody(120); n.started({ t: 'started', pattern: 'one', prize: 'Meat tray' });
  ok(name + ': a NEW GAME while the phone sat on the last card, scrolled 120 (its own "started" branch, then the new card): the new card starts at the top',
     n.by() === 0 && !n.$('vCard').classList.contains('hidden'), n.by() + ' ' + JSON.stringify(n.calls));
  n.scrollBody(120); before = n.calls.length; n.show('vCard');
  ok(name + ': and the next ' + (name === 'bingo' ? 'ball' : 'song') + ' of that new game leaves the scroll alone again', n.by() === 120 && n.calls.length === before, n.by());

  var j = makePhone(PAGE, VIEWS); j.show('vJoin'); j.scrollBody(120); before = j.calls.length; j.started({ t: 'started', pattern: 'one', prize: 'Meat tray' }, true);
  ok(name + ': a phone still on the JOIN FORM (not joined, no box focused), scrolled 120, when the host taps Start: it stays at 120, no call',
     j.by() === 120 && j.calls.length === before && !j.$('vJoin').classList.contains('hidden') && j.view() === 'vJoin', j.by() + ' ' + j.view() + ' ' + JSON.stringify(j.calls.slice(before)));

  var w = makePhone(PAGE, VIEWS, { scroller: 'window' }); w.show('vJoin'); w.scrollWin(120); w.show('vWait');
  ok(name + ': only the window scrolled (a browser where the window is the scroller): still back at the top, the body never touched',
     w.y() === 0 && w.by() === 0 && w.calls.indexOf('body=0') < 0 && /"behavior":"instant"/.test(w.calls.join()), JSON.stringify(w.calls));
  var o = makePhone(PAGE, VIEWS, { scroller: 'window', oldSafari: true }); o.show('vJoin'); o.scrollWin(120); o.show('vWait');
  ok(name + ': an older iPhone that refuses scrollTo({...}) still goes to the top (scrollTo(0,0))', o.y() === 0 && o.calls.join() === '0,0', JSON.stringify(o.calls));

  var f = makePhone(PAGE, VIEWS); var box = { tagName: 'INPUT' }; f.$('vJoin').kids.push(box); f.doc.activeElement = box;
  f.show('vNoRoom'); f.scrollBody(120); before = f.calls.length; f.show('vJoin');
  ok(name + ': the body scrolled but someone is typing in a box on the screen being shown: left alone, no call', f.by() === 120 && f.calls.length === before, f.by() + ' ' + JSON.stringify(f.calls));
  f.show('vWait');
  ok(name + ': a box left focused on the join screen does not hold the lobby down', f.by() === 0, f.by());

  var z = makePhone(PAGE, VIEWS); z.show('vNoRoom'); z.show('vJoin'); z.show('vWait'); z.show('vCard'); z.show('vLost');
  ok(name + ': nothing scrolled anywhere (window, html and body at 0): no call at all', z.calls.length === 0, JSON.stringify(z.calls));

  var oldToTop = 'function toTop(which){ try{ var a=document.activeElement, v=$(which); if(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName||"") && v && v.contains && v.contains(a)) return; ' +
    'var se=document.scrollingElement||document.documentElement; if(!((window.pageYOffset||0)>0 || (se && se.scrollTop>0))) return; ' +
    'try{ window.scrollTo({ top:0, left:0, behavior:"instant" }); }catch(e){ window.scrollTo(0,0); } if((window.pageYOffset||0)>0) window.scrollTo(0,0); }catch(e){} }';
  var h = makePhone(PAGE, VIEWS, { code: oldToTop + liftFrom(PAGE, 'show') }); h.show('vJoin'); h.scrollBody(120); h.show('vWait'); var seen = [h.by()]; h.show('vCard'); seen.push(h.by());
  ok(name + ': this check can fail: a window-only toTop() (the trivia 5i one) leaves the body at 120 on the lobby and the card, as Chrome saw on trivia',
     seen.join() === '120,120' && h.calls.length === 0, seen.join() + ' ' + JSON.stringify(h.calls));
}

/* THE IN-PLAY MESSAGES NEVER MOVE THE PAGE (review-phones-backtotop-7dec SHOULD 2). Each runs the page's own branch. */
function inPlaySuite(name, PAGE, VIEWS, cases) {
  print(name + ': EVERY IN-PLAY MESSAGE (its own branch of the page) LEAVES A SCROLLED CARD WHERE IT IS');
  cases.forEach(function (c) {
    var p = makePhone(PAGE, VIEWS); p.show('vCard'); p.scrollBody(120); var b0 = p.calls.length;
    p.inPlay(c.t, c.m);
    ok(name + ': ' + c.say + ' on a card scrolled 120: still 120, toTop never called, shownView still the card',
       p.by() === 120 && p.calls.length === b0 && p.view() === 'vCard' && !p.$('vCard').classList.contains('hidden'),
       p.by() + ' ' + p.view() + ' ' + JSON.stringify(p.calls.slice(b0)));
  });
}
inPlaySuite('bingo', BINGO, ['vNoRoom', 'vJoin', 'vWait', 'vCard', 'vWon', 'vLost', 'vPaper'], [
  { t: 'ball', m: { t: 'ball', called: [7, 12, 41] }, say: 'a new ball ("ball")' },
  { t: 'winner', m: { t: 'winner', cont: true, pattern: 'one', next: 'two', nextPrize: 'Drinks', pid: 'other', name: 'Ann', winners: [{ pid: 'other', name: 'Ann', cardNo: 4 }] }, say: 'someone else won a stage and the game plays on ("winner" with cont)' },
  { t: 'winner', m: { t: 'winner', cont: true, pattern: 'one', next: 'two', pid: 'me', name: 'Me', winners: [{ pid: 'me', name: 'Me', cardNo: 1 }] }, say: 'this phone won a stage and the game plays on ("winner" with cont, mine)' }
]);
inPlaySuite('musical', MUSICAL, ['vNoRoom', 'vJoin', 'vWait', 'vCard', 'vWon', 'vLost'], [
  { t: 'played', m: { t: 'played', played: [3, 9], played_ids: ['a', 'b'] }, say: 'a new song ("played")' },
  { t: 'carryon', m: { t: 'carryon', pattern: 'two', prize: 'Drinks', played: [3, 9] }, say: 'the next pattern on the same card ("carryon")' }
]);

/* shownView IS WRITTEN IN THREE PLACES ONLY: its declaration, show(), and the joined-phone line of "started". Any other write
   (a ball, a song, a stage won, a repaint) could throw a player to the top mid-game. A static scan of each page's source. */
function pinWrites(name, PAGE) {
  var re = /shownView\s*=(?!=)/g, hits = [], mm;
  while ((mm = re.exec(PAGE))) hits.push(mm.index);
  var showSrc = liftFrom(PAGE, 'show'), si = PAGE.indexOf(showSrc), st = liftStarted(PAGE), sti = PAGE.indexOf(st);
  var where = hits.map(function (i) {
    if (PAGE.slice(i - 4, i) === 'var ' && PAGE.substr(i, 13) === 'shownView="";') return 'decl';
    if (i > si && i < si + showSrc.length) return 'show';
    if (i > sti && i < sti + st.length) return PAGE.slice(i - 13, i) === 'if(P.joined) ' ? 'started-joined' : 'started-unguarded';
    return 'OTHER@' + PAGE.slice(0, i).split('\n').length;
  });
  ok(name + ': shownView is written in exactly three places: its declaration, show() and "if(P.joined) shownView" in "started"',
     where.join() === 'decl,show,started-joined', where.join());
}
pinWrites('bingo', BINGO);
pinWrites('musical', MUSICAL);

suite('bingo', BINGO, ['vNoRoom', 'vJoin', 'vWait', 'vCard', 'vWon', 'vLost', 'vPaper']);
suite('musical', MUSICAL, ['vNoRoom', 'vJoin', 'vWait', 'vCard', 'vWon', 'vLost']);

print('bingo: THE PAPER NOTICE (show() paints vPaper over everything while it stands)');
var pp = makePhone(BINGO, ['vNoRoom', 'vJoin', 'vWait', 'vCard', 'vWon', 'vLost', 'vPaper']); pp.show('vCard'); pp.scrollBody(120); pp.paper(true); pp.show('vCard');
ok('bingo: the paper notice comes up over a scrolled card: it starts at the top', pp.by() === 0 && !pp.$('vPaper').classList.contains('hidden'), pp.by());
pp.scrollBody(120); var ppb = pp.calls.length; pp.show('vCard'); pp.show('vWait');
ok('bingo: a ball or the lobby asked for while the notice stands repaints the notice only: its scroll is left alone', pp.by() === 120 && pp.calls.length === ppb, pp.by());

print('');
print(bad ? (bad + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
