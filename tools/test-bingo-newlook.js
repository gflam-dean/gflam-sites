/* NUMBER BINGO, THE NEW LOOK: THE RULES UNDER IT (Dean, 3 Nov 2026; built 12 Nov 2026 on feature/newlook-bingo-12nov).

   RUNS the shipped code, lifted out of the pages with small stubs, and reads the pages' markup and CSS:

     1. the claim button's words follow the pattern ("I've got a line" only on a one-line game; two lines, full house, a named row,
        four corners and a venue's own pattern each say so), never a fixed word that contradicts the pattern
     2. the called-number block on the phone: the newest number in the ring, "N of 90 called", the five before it newest first
     3. tickets: the closest ticket first (order and a class, the tickets stay in the page in their own order), each ticket's
        "N to go" on its own right, and the label's text still reads as before for the older suites
     4. the phone is the shared new-look frame (/app/vp-phone.css), nothing under 15px in the new look's own CSS (phone and
        console), no em dash, venueplay in lowercase
     5. the wall: the shared join screen, the game name and round in the title line, the called number in a ring, NO player or
        answered count anywhere on any bingo wall layer, the F winner ring "BINGO ON n" with NO card number showing, and no
        ring at all on a real-balls night
     6. the 18+ tick is still there (Victoria and the ACT: Anisimoff Legal, 8 Oct 2026), only restyled
     7. PRESENTATION ONLY: the draw, ticket, mark and claim code the look sits on is untouched (the same functions, by name)

   Run: jsc tools/test-bingo-newlook.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + saw : '')); } }
function lift(text, name, label) {
  var i = text.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + label + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}
var PLAY = readFile('venueplay/play.html');
var TV = readFile('venueplay/tv.html');
var CON = readFile('venueplay/app/index.html');
function between(t, a, b) { var i = t.indexOf(a); if (i < 0) throw new Error('no marker ' + a); var j = t.indexOf(b, i); return t.slice(i, j < 0 ? t.length : j); }

print('\n== 1. the claim words follow the pattern ==');
(function () {
  var P = { pattern: 'one' }, PATS = {};
  var PATTERN_NAMES = { one: 'One line', two: 'Two lines', full: 'Full house', corners: 'Four corners', top: 'Top line', middle: 'Middle line', bottom: 'Bottom line' };
  var src = lift(PLAY, 'patName', 'play.html') + lift(PLAY, 'claimWords', 'play.html') + 'return claimWords;';
  var cw = new Function('P', 'PATS', 'PATTERN_NAMES', src)(P, PATS, PATTERN_NAMES);
  function w(k) { P.pattern = k; return cw(); }
  show('one line: "I’ve got a line"', w('one') === 'I’ve got a line', w('one'));
  show('two lines: "I’ve got two lines", never "a line"', w('two') === 'I’ve got two lines', w('two'));
  show('full house: "Full house"', w('full') === 'Full house', w('full'));
  show('a named row says which: top, middle, bottom', w('top') === 'I’ve got the top line' && w('middle') === 'I’ve got the middle line' && w('bottom') === 'I’ve got the bottom line');
  show('four corners says so', w('corners') === 'I’ve got four corners', w('corners'));
  PATS['c:11111111-1111-1111-1111-111111111111'] = { name: 'Any 3 & up' };
  show('a venue’s own pattern is named: "I’ve got Any 3 & up"', w('c:11111111-1111-1111-1111-111111111111') === 'I’ve got Any 3 & up', w('c:11111111-1111-1111-1111-111111111111'));
  show('only the one-line game ever says "a line"', ['two', 'full', 'top', 'middle', 'bottom', 'corners'].every(function (k) { return !/a line$/.test(w(k)); }));
  show('the button is painted from the pattern every time the cards are painted, and starts as the one-line words', /paintClaimWords\(\);\s*paintRow2\(\);/.test(PLAY) && />I&#39;ve got a line<\/button>/.test(PLAY));
})();

print('\n== 2. the called number: a ring, the count, the last five ==');
(function () {
  var P = { called: [7, 42, 13, 88, 31, 64, 5, 77, 26, 90, 19, 53] };
  var lc = new Function('P', lift(PLAY, 'lastCalledHtml', 'play.html') + 'return lastCalledHtml;')(P);
  var h = lc();
  show('the newest number is in the ring', /<span class="lcring"><span class="lcnum">53<\/span><\/span>/.test(h), h);
  show('"12 of 90 called" (the run-up suites read .lcsub)', /<span class="lcsub">12 of 90 called<\/span>/.test(h), h);
  var chips = (h.match(/<span class="lcprev">(\d+)<\/span>/g) || []).map(function (x) { return +/>(\d+)</.exec(x)[1]; });
  show('the five before it, newest first: 19 90 26 77 5', chips.join(',') === '19,90,26,77,5', chips.join(','));
  P.called = [4, 9];
  var h2 = lc(); var c2 = (h2.match(/lcprev/g) || []).length;
  show('early in a game it shows only what there is (one before)', c2 === 1 && /lcnum">9</.test(h2), h2);
  P.called = [];
  show('before the first ball: "No numbers called yet"', /No numbers called yet/.test(lc()));
})();

print('\n== 3. tickets: closest first, "N to go" on the right ==');
(function () {
  show('the label has the ticket on the left and "N to go" on the right, and its text still reads "... · N to go"', /<span class="tkn"><\/span><span class="tksep"> · <\/span><span class="tkg"><\/span>/.test(PLAY) && /querySelector\("\.tkg"\)\.textContent=_g/.test(PLAY));
  show('the closest ticket is picked and classed .best, ties to the lower ticket', /te\.classList\.toggle\("best", oi===_best && _bt<99\)/.test(PLAY));
  show('the order is CSS order (never a rebuild), and not in the pages layout where the page is the ticket’s place', /te\.style\.order = \(lay==="pages"\) \? "" :/.test(PLAY));
  show('the page still builds the tickets in their own order (data-ti, data-card, data-n untouched)', /tk\.setAttribute\("data-ti",i\)/.test(PLAY) && /cell\.setAttribute\("data-card",i\); cell\.setAttribute\("data-n",n\)/.test(PLAY));
  show('"Highlight my lines" is a menu switch, off by default, remembered on this phone (vp-bhl), drawn in the gutter from the real cells', /id="hlChk"/.test(PLAY) && /localStorage\.getItem\("vp-bhl"\)==="1"/.test(PLAY) && /function drawLines\(tk\)/.test(PLAY));
})();

print('\n== 4. the shared frame, no tiny text, no em dash, lowercase venueplay ==');
(function () {
  show('the phone loads /app/vp-phone.css and has the option 5 header, the six code boxes, the pattern pill and the PRIZE label, the bottom sheet menu and our logo at the foot', /href="\/app\/vp-phone\.css"/.test(PLAY) && /id="hdrVenueName"/.test(PLAY) && /id="codeBoxes"/.test(PLAY) && /id="hdrPat"/.test(PLAY) && /class="vp-plabel">Prize</.test(PLAY) && /class="vp-menu hidden" id="menuPanel"/.test(PLAY) && /<div class="pfoot">/.test(PLAY));
  show('no separate "Connected" word and no player name in the header: the old .cardhead is hidden in the new look', /#vCard \.cardhead,#vCard \.cardctl\{display:none\}/.test(PLAY));
  var css = between(PLAY, 'THE NEW LOOK, NUMBER BINGO (Dean', '</style>');
  var small = (css.match(/font-size:\s*(\d+(?:\.\d+)?)px/g) || []).filter(function (x) { return parseFloat(/(\d+(?:\.\d+)?)px/.exec(x)[1]) < 15; });
  show('the phone’s new-look CSS has nothing under 15px', small.length === 0, small.join(' '));
  var small2 = (css.match(/clamp\(\s*(\d+(?:\.\d+)?)px/g) || []).filter(function (x) { return parseFloat(/(\d+(?:\.\d+)?)px/.exec(x)[1]) < 15; });
  show('and no clamp() that starts under 15px', small2.length === 0, small2.join(' '));
  var ccss = between(CON, 'THE NEW LOOK, NUMBER BINGO CALLER CONSOLE', '</style>');
  var small3 = (ccss.match(/font-size:\s*(\d+(?:\.\d+)?)px/g) || []).filter(function (x) { return parseFloat(/(\d+(?:\.\d+)?)px/.exec(x)[1]) < 15; });
  show('the console new-look CSS has nothing under 15px, and every rule in it is scoped to #bingoView', small3.length === 0 && ccss.split('\n').filter(function (l) { return /\{/.test(l) && !/^\s*\/?\*/.test(l); }).every(function (l) { return /^\s+#bingoView/.test(l); }), small3.join(' '));
  var all = [css, ccss, between(TV, 'THE NEW LOOK, NUMBER BINGO (Dean', '.in-tvapp #tvFsBtn')].join('\n');
  show('no em dash in any new-look block', all.indexOf('—') < 0);
  show('venueplay is lowercase in everything the new look adds to the phone', !/VenuePlay/.test(PLAY.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\/\/[^\n]*/g, '')));
})();

print('\n== 5. the wall ==');
(function () {
  var layers = ['tvLobby', 'tvRun', 'tvClaim', 'tvWin'].map(function (id) {
    var i = TV.indexOf('id="' + id + '"'); var j = TV.indexOf('<!-- BINGO:', i + 10); return TV.slice(i, j < 0 ? i + 6000 : j);
  }).join('\n');
  show('the join screen is the shared one: .layer.join, SCAN TO PLAY, the code in its box, the game name in the title line', /class="layer join hidden" id="tvLobby"/.test(TV) && /class="scanplay">Scan to play/.test(TV) && /<script src="\/app\/vp-tvgame\.js">/.test(TV) && /class="toplbl jtitle"><span class="tl-night">Bingo</.test(TV));
  show('the running wall: pattern and prize in the title line (same ids), the ring, "Last five", the count, the board', /<b id="tvPattern">/.test(TV) && /id="tvPrize"/.test(TV) && /class="curball"/.test(TV) && /Last five/.test(TV) && /id="tvBallCount"/.test(TV) && /id="tvBoard"/.test(TV));
  show('NO player or answered count on any bingo wall layer (Dean, 4 Nov 2026)', !/players|playing now|answered|tvPlayers|playerCount/i.test(layers.replace(/Playing for/g, '')), '');
  show('the win screen is F: a ring with the number, "BINGO ON n", the name, WINS and the prize', /id="winRing"/.test(TV) && /id="winOn"/.test(TV) && /id="winEye"/.test(TV) && /id="winsLabel"/.test(TV));
  show('and the card number is never visible on the wall', /#tvWin #winCardPart\{display:none!important\}/.test(TV));
  var stub = {};
  function $(id) { return stub[id] || (stub[id] = { style: {}, textContent: '', innerHTML: '' }); }
  var state = { called: [4, 23, 41], claimOn: 23, pattern: 'one', prize: 'Meat tray', winner: null };
  var PATTERN_NAMES = { one: 'One line' }, PATS = {};
  var src = lift(TV, 'patName', 'tv.html') + lift(TV, 'shownPrize', 'tv.html') + lift(TV, 'joinNames', 'tv.html') + lift(TV, 'lastCalledNo', 'tv.html') + lift(TV, 'renderWin', 'tv.html') + 'return renderWin;';
  var rw = new Function('$', 'state', 'PATTERN_NAMES', 'PATS', src)($, state, PATTERN_NAMES, PATS);
  state.winner = { name: 'Ann', cardNo: 332, prize: 'Meat tray', pattern: 'one' };
  rw();
  show('a phone win: the ring shows the number the claim was called on, the eyebrow says "Bingo on 23", the name and the prize', $('winOn').textContent === 23 && $('winRing').style.display === '' && $('winEye').textContent === 'Bingo on 23' && $('winName').textContent === 'Ann' && $('winPrizeVal').textContent === 'Meat tray', [$('winOn').textContent, $('winEye').textContent]);
  state.winner = { caller: true, pattern: 'one', prize: 'Meat tray' };
  rw();
  show('a real-balls win has no number and no ring, only the pattern and the prize', $('winRing').style.display === 'none' && $('winEye').textContent === 'Bingo' && $('winName').textContent === 'One line');
  state.winner = { name: 'Ann', number: 41, prize: 'x', pattern: 'one' };
  rw();
  show('a winner message that carries the number wins over the board', $('winOn').textContent === 41);
  show('claim time records the number once, and nothing else changes there', /state\.claimOn=lastCalledNo\(\);/.test(TV));
})();

print('\n== 6. the 18+ tick is still asked where the state asks ==');
(function () {
  show('the tick, its words and its button are in the page, in the new look', /id="age18Chk"/.test(PLAY) && /> I am 18 or over<\/label>/.test(PLAY) && /id="age18Btn"/.test(PLAY) && /font:400 44px\/1\.02 Anton/.test(PLAY));
})();

print('\n== 7. presentation only: the logic the look sits on is untouched ==');
(function () {
  ['cryptoInt', 'cardShort', 'cardMeetsPattern', 'calledSet', 'pressBingo', 'rowMissing', 'updateTension', 'pageForCalled', 'structureKey'].forEach(function (f) {
    show('play.html still has ' + f + '()', PLAY.indexOf('function ' + f + '(') >= 0);
  });
  ['buildBoard', 'updateBoard', 'revealBall', 'landBall', 'renderRun', 'renderClaim', 'calledSet'].forEach(function (f) {
    show('tv.html still has ' + f + '()', TV.indexOf('function ' + f + '(') >= 0);
  });
})();

/* 8. NO "the prize" ON THE WALL (Jobs row 1141, 5 Dec 2026: the 30 Nov wall read "One line · the prize"). The console's stand-in
   "the prize" (any case, any spaces), an empty prize and no prize at all show NOTHING: the top line is the pattern alone (no
   dangling dot), the win screen drops its whole "Wins" / "Prize" line, the end-of-game list has no prize. A prize a host typed
   shows exactly as it did before, "the prize fund" included. Each TV state x each kind of prize, on the real functions. */
print('\n== 8. no "the prize" on the wall: no prize shows nothing, a typed prize shows exactly as typed ==');
(function () {
  var dm = /var state=\{ phase:"lobby", pattern:"one", prize:"([^"]*)", called:\[\]/.exec(TV);
  var LONG = 'Two nights for two at the Hotel on the hill with breakfast, dinner on the Saturday and a late checkout on the Sunday morning';
  var KINDS = [
    { k: 'no prize sent yet (the TV\'s own start)', p: dm ? dm[1] : 'NO STATE LINE', none: true },
    { k: 'the console default "the prize"', p: 'the prize', none: true },
    { k: '"The Prize " (another case, spaces)', p: ' The Prize ', none: true },
    { k: 'empty (a host message set it to "")', p: '', none: true },
    { k: 'a real prize "$50 bar tab"', p: '$50 bar tab' },
    { k: '"the prize fund" (has the words, is not the default)', p: 'the prize fund' },
    { k: 'accents "Café voucher, crème brûlée"', p: 'Café voucher, crème brûlée' },
    { k: 'a long prize', p: LONG },
    /* the setup wizard's no prize (main 1147): its ticked box reads "No prize", a round for no prize fills "No prize this round" */
    { k: 'the wizard\'s ticked box "No prize"', p: 'No prize', none: true },
    { k: 'a round for no prize "No prize this round"', p: 'No prize this round', none: true },
    { k: '" no  PRIZE   this ROUND " (another case, spaces)', p: ' no  PRIZE   this ROUND ', none: true },
    { k: '"No prize needed bar tab" (starts with the words, is a prize)', p: 'No prize needed bar tab' }
  ];
  show('the TV starts with no prize at all, not the words "the prize" (state, top line markup, win markup)', !!dm && dm[1] === '' &&
       /<span class="tl-dot" id="tvPrizeDot" style="display:none"> &middot; <\/span><span id="tvPrize"><\/span>/.test(TV) &&
       /<div class="winline" id="winLine"><span class="winslabel" id="winsLabel">Wins<\/span><span class="winprize" id="winPrizeVal"><\/span><\/div>/.test(TV),
       dm && dm[1]);
  var stub = {};
  function $(id) { return stub[id] || (stub[id] = { style: {}, textContent: '', innerHTML: '', appendChild: function () {} }); }
  var doc = { createElement: function () { return { className: '', textContent: '' }; } };
  var state = { called: [], claimOn: 0, pattern: 'one', prize: '', winner: null }, endWins = [];
  var PATTERN_NAMES = { one: 'One line', two: 'Two lines' }, PATS = {};
  var src = lift(TV, 'patName', 'tv.html') + lift(TV, 'shownPrize', 'tv.html') + lift(TV, 'joinNames', 'tv.html') + lift(TV, 'lastCalledNo', 'tv.html') +
            lift(TV, 'renderRun', 'tv.html') + lift(TV, 'renderWin', 'tv.html') + lift(TV, 'noteEndWin', 'tv.html') + 'return { run: renderRun, win: renderWin, end: noteEndWin, shown: shownPrize };';
  var f = new Function('$', 'document', 'state', 'endWins', 'PATTERN_NAMES', 'PATS', 'restBall', 'updateBoard', 'ballInFlight', src)($, doc, state, endWins, PATTERN_NAMES, PATS, function () {}, function () {}, false);
  function before(m) { return (typeof m.prize === 'string' && m.prize) ? m.prize : state.prize; }   // the win line as it was painted before row 1141
  KINDS.forEach(function (c) {
    // the lobby (a real-balls lobby paints the title line; a phone night's join screen has no prize on it at all)
    stub = {}; state.called = []; state.prize = c.p; f.run();
    var lob = [$('tvPattern').textContent, $('tvPrize').textContent, $('tvPrizeDot').style.display];
    show('lobby, ' + c.k + ': ' + (c.none ? '"One line" alone, no dot' : 'One line · the prize exactly as typed'),
         c.none ? (lob[0] === 'One line' && lob[1] === '' && lob[2] === 'none') : (lob[1] === c.p && lob[2] === ''), JSON.stringify(lob));
    // running: balls on the board, the stage prize as the started message set it
    stub = {}; state.called = [4, 23, 41]; state.prize = c.p; f.run();
    var run = [$('tvPrize').textContent, $('tvPrizeDot').style.display];
    show('running, ' + c.k + ': ' + (c.none ? 'no prize and no dot' : 'the prize exactly as typed, with its dot'),
         c.none ? (run[0] === '' && run[1] === 'none') : (run[0] === c.p && run[1] === ''), JSON.stringify(run));
    // a phone-claim win: the winner message carries the stage prize (an older console sends none: the game prize stands in)
    stub = {}; state.claimOn = 23; state.prize = c.p; state.winner = { name: 'Ann', cardNo: 332, prize: c.p, pattern: 'one' }; f.win();
    var w1 = [$('winName').textContent, $('winLine').style.display, $('winPrizeVal').textContent];
    stub = {}; state.winner = { name: 'Ann', cardNo: 332, pattern: 'one' }; f.win();
    var w1b = [$('winLine').style.display, $('winPrizeVal').textContent];
    show('phone-claim win, ' + c.k + ': ' + (c.none ? 'the name, and no "Wins" line at all' : 'Wins and the prize exactly as before (with and without the prize on the message)'),
         w1[0] === 'Ann' && (c.none ? (w1[1] === 'none' && w1[2] === '' && w1b[0] === 'none' && w1b[1] === '')
                                    : (w1[1] === '' && w1[2] === c.p && w1[2] === before({ prize: c.p }) && w1b[0] === '' && w1b[1] === c.p)), JSON.stringify([w1, w1b]));
    // a paper-book win (real balls): a console from before row 1141 falls back to "the prize"; this one sends "" when none
    stub = {}; state.prize = c.p; state.winner = { caller: true, pattern: 'one', prize: c.none ? 'the prize' : c.p }; f.win();
    var w2 = [$('winName').textContent, $('winsLabel').textContent, $('winLine').style.display, $('winPrizeVal').textContent];
    stub = {}; state.winner = { caller: true, pattern: 'one', prize: c.none ? '' : c.p }; f.win();
    var w2b = [$('winLine').style.display, $('winPrizeVal').textContent];
    show('paper-book win, ' + c.k + ': ' + (c.none ? 'One line, and no "Prize" line (old console or new)' : '"Prize" and the prize exactly as typed'),
         w2[0] === 'One line' && (c.none ? (w2[2] === 'none' && w2[3] === '' && w2b[0] === 'none' && w2b[1] === '')
                                         : (w2[1] === 'Prize' && w2[2] === '' && w2[3] === c.p && w2b[1] === c.p)), JSON.stringify([w2, w2b]));
    // the end-of-game list
    endWins.length = 0; state.prize = c.p; f.end({ name: 'Ann', prize: c.p, pattern: 'one' }); f.end({ caller: true, pattern: 'one' });
    show('end-of-game list, ' + c.k + ': ' + (c.none ? 'no prize on either row' : 'the prize exactly as typed on both rows'),
         endWins.length === 2 && endWins[0].prize === (c.none ? '' : c.p) && endWins[1].prize === (c.none ? '' : c.p), JSON.stringify(endWins));
  });
  // a real stage prize on the winner message still beats the game's prize; the stand-in on the message never hides a real game prize
  stub = {}; state.prize = 'Meat tray'; state.winner = { name: 'Ann', cardNo: 1, prize: 'the prize', pattern: 'one' }; f.win();
  show('a winner message carrying "the prize" while the game has a real prize shows the real one; a typed prize is never trimmed or changed (" Meat tray ")', $('winPrizeVal').textContent === 'Meat tray' && $('winLine').style.display === '' && f.shown(' Meat tray ') === ' Meat tray ', $('winPrizeVal').textContent);

  /* THE CONSOLE (app/index.html): the screens are sent "" for its stand-in; the box and its Start check are untouched. */
  var wp = new Function(lift(CON, 'wallPrize', 'app/index.html') + 'return wallPrize;')();
  show('the console tells the screens "" for "the prize", "The Prize ", "", blanks and no value, and any typed prize exactly as typed',
       wp('the prize') === '' && wp(' The Prize ') === '' && wp('') === '' && wp('   ') === '' && wp(undefined) === '' &&
       wp('$50 bar tab') === '$50 bar tab' && wp(' Meat tray ') === ' Meat tray ' && wp('the prize fund') === 'the prize fund' && wp('Café voucher, crème brûlée') === 'Café voucher, crème brûlée' && wp(LONG) === LONG,
       [wp('the prize'), wp('the prize fund')]);
  show('the console tells the screens "" for the setup wizard\'s "No prize" and "No prize this round" (any case, any spaces), and only those: "No prize needed bar tab", "No prizes", "No prize this round, next round a meat tray" go exactly as typed',
       wp('No prize') === '' && wp(' no PRIZE ') === '' && wp('No prize this round') === '' && wp('No  prize\tthis round ') === '' &&
       wp('No prize needed bar tab') === 'No prize needed bar tab' && wp('No prizes') === 'No prizes' && wp('No prize this round, next round a meat tray') === 'No prize this round, next round a meat tray' && wp(' No prize, ') === ' No prize, ',
       [wp('No prize'), wp('No prize needed bar tab')]);
  var G = { prize: 'the prize', callerWin: { wid: 'w1', pattern: 'one', prize: 'the prize' } };
  var msgs = new Function('G', lift(CON, 'wallPrize', 'app/index.html') + lift(CON, 'winnerMsg', 'app/index.html') + lift(CON, 'callerWinMsg', 'app/index.html') + 'return { w: winnerMsg, c: callerWinMsg };')(G);
  var ann = [{ pid: 'p1', name: 'Ann', cardNo: 3, pattern: 'one' }];
  var a = [msgs.w(ann, false).prize, msgs.c().prize];
  G.prize = 'the prize fund'; G.callerWin.prize = 'the prize fund';
  var b = [msgs.w(ann, false).prize, msgs.c().prize];
  show('the winner messages (phone claim and paper book) carry "" for the stand-in and a typed prize as typed', a[0] === '' && a[1] === '' && b[0] === 'the prize fund' && b[1] === 'the prize fund', JSON.stringify([a, b]));
  var sent = [];
  var ss = new Function('G', 'send', 'calledArray', 'playerCount', 'claimHolders', lift(CON, 'wallPrize', 'app/index.html') + lift(CON, 'sendState', 'app/index.html') + 'return sendState;')(
    { prize: 'the prize', pattern: 'one', status: 'setup' }, function (o) { sent.push(o); }, function () { return []; }, function () { return 0; }, function () { return []; });
  ss();
  show('the setup/lobby state the console sends carries "" for the stand-in, not the words', sent.length === 1 && sent[0].t === 'state' && sent[0].prize === '', JSON.stringify(sent[0] && sent[0].prize));
  show('both "started" sends (Start, New game) carry wallPrize(G.prize), and no screen message carries the raw G.prize',
       CON.split('send({ t:"started", pattern:G.pattern, prize:wallPrize(G.prize), defaultCards:G.defaultCards').length === 3 && !/send\(\{ t:"(started|state)"[^}]*prize:G\.prize\b/.test(CON));
  var box = { value: '', style: {}, focus: function () {}, select: function () {} }, toasts = [];
  var rp = new Function('$', 'showToast', 'setTimeout', lift(CON, 'requirePrize', 'app/index.html') + 'return requirePrize;')(function () { return box; }, function (t) { toasts.push(t); }, function () {});
  var r1 = rp(); box.value = '   '; var r2 = rp(); box.value = 'Meat tray'; var r3 = rp();
  show('the prize box still starts empty and Open lobby and Start still refuse an empty one (requirePrize)',
       /id="prizeInput" placeholder="e\.g\. \$50 bar tab">/.test(CON) && r1 === null && r2 === null && r3 === 'Meat tray' && toasts.length === 2 &&
       (CON.match(/requirePrize\(\)===null\) return;|_p=requirePrize\(\); if\(_p===null\) return;/g) || []).length === 3, JSON.stringify([r1, r2, r3, toasts.length]));
})();

/* 9. KEEP PLAYING: THE NEXT PRIZE IS NO PRIZE TOO (Jobs row 1141 follow-up, 5 Dec 2026). The console's Keep playing box
   ("Prize for it") went to the screens as typed (msg.nextPrize), and the bingo phone only knew "the prize", so a host who typed
   "No prize" there put "No prize" in the phone's header, on its win card and on "See the host to collect". Now the console sends
   the box through wallPrize ("" for none) and the phone has noPrize, the same rule word for word as the five other helpers, on
   every prize it takes in or shows. The stored prize (G.prize, prizesWon) is untouched. Each kind of prize, on the real
   functions: the console's Keep playing, then a phone hearing it from this console AND from an older one (raw words). */
print('\n== 9. Keep playing: the next prize is no prize too (console nextPrize, the bingo phone everywhere) ==');
(function () {
  function body(t, n, label) { var x = lift(t, n, label); return x.slice(x.indexOf('{')) + '\n'; }
  var rule = body(TV, 'shownPrize', 'tv.html');
  var helpers = [['venueplay/app/index.html', 'wallPrize'], ['venueplay/app/musical/screen.html', 'shownPrize'],
                 ['venueplay/app/musical/host.html', 'wallPrize'], ['venueplay/app/musical/play.html', 'noPrize']];
  show('the bingo phone\'s noPrize is the same rule, word for word, as tv.html shownPrize, app/index.html wallPrize, musical/screen.html shownPrize, musical/host.html wallPrize and musical/play.html noPrize',
       rule.length > 60 && body(PLAY, 'noPrize', 'play.html') === rule && /t==="no prize" \|\| t==="no prize this round"/.test(rule) &&
       helpers.every(function (h) { return body(readFile(h[0]), h[1], h[0]) === rule; }), body(PLAY, 'noPrize', 'play.html'));
  var LONG = 'Two nights for two at the Hotel on the hill with breakfast, dinner on the Saturday and a late checkout on the Sunday morning';
  var KINDS = [
    { k: '"the prize"', p: 'the prize', none: true },
    { k: '" The Prize "', p: ' The Prize ', none: true },
    { k: 'an empty box (the game prize "the prize" stands in)', p: '', none: true },
    { k: '"No prize"', p: 'No prize', none: true },
    { k: '"No prize this round"', p: 'No prize this round', none: true },
    { k: '" no  PRIZE   this ROUND "', p: ' no  PRIZE   this ROUND ', none: true },
    { k: '"$100 house"', p: '$100 house' },
    { k: '"the prize fund"', p: 'the prize fund' },
    { k: '"No prize needed bar tab"', p: 'No prize needed bar tab' },
    { k: 'accents "Café voucher, crème brûlée"', p: 'Café voucher, crème brûlée' },
    { k: 'a long prize', p: LONG }
  ];
  // THE CONSOLE: the real keepPlaying, announce, winnerMsg and wallPrize, with the game prize still the stand-in
  function els() {
    var st = {};
    return function (id) { return st[id] || (st[id] = { id: id, value: '', textContent: '', innerHTML: '', style: {}, hidden: false, children: [],
      classList: { _c: {}, toggle: function (c, on) { this._c[c] = !!on; }, add: function (c) { this._c[c] = true; }, remove: function (c) { this._c[c] = false; }, contains: function (c) { return !!this._c[c]; } },
      querySelector: function () { return st['.vp-plabel'] || (st['.vp-plabel'] = { style: {} }); }, insertBefore: function () {}, appendChild: function () {} }); };
  }
  function consoleKeep(p) {
    var $c = els(), sent = [], noted = [];
    $c('nextPatternSel').value = 'two'; $c('nextPrizeIn').value = p;
    var G = { prize: 'the prize', pattern: 'one', lastWins: [{ pid: 'me', name: 'Ann', cardNo: 7, pattern: 'one', seq: 1 }], prizesWon: [], claimIdx: 0 };
    var kp = new Function('G', '$', 'send', 'NEW_PAT', 'nextPattern', 'rememberPat', 'notePrize', 'sendState', 'saveGame', 'renderConsole', 'syncNextBtn', 'winShownWid',
      lift(CON, 'wallPrize', 'app/index.html') + lift(CON, 'winnerMsg', 'app/index.html') + lift(CON, 'announce', 'app/index.html') + lift(CON, 'keepPlaying', 'app/index.html') + 'return keepPlaying;')(
      G, $c, function (o) { sent.push(o); }, '__new', function () { return 'two'; }, function () {}, function (k, v) { noted.push(v); }, function () {}, function () {}, function () {}, function () {}, function () { return ''; });
    kp();
    return { msg: sent[0] || {}, G: G, noted: noted };
  }
  // THE PHONE: the real winner branch of onMsg, route (YOU WON), paintRow2 and renderStageWin, with noPrize
  var wb = (function () { var i = PLAY.indexOf('else if(m.t==="winner"){'); if (i < 0) throw new Error('no winner branch in play.html'); var k = PLAY.indexOf('{', i), d = 0, a = k;
    do { if (PLAY[k] === '{') d++; else if (PLAY[k] === '}') d--; k++; } while (d > 0); return PLAY.slice(a + 1, k - 1); })();
  function phone(msgs, prior) {
    var $p = els(), PATTERN_NAMES = { one: 'One line', two: 'Two lines', full: 'Full house' };
    var P = { pid: 'me', prize: prior, pattern: 'one', stageWins: [], stageNote: '', cards: [], joined: true, active: true, won: false, ended: false, sharedWith: [], room: 'R' };
    var f = new Function('P', '$', 'PATTERN_NAMES', 'PATS', '_paper', 'paintPin', 'show', 'askAfterClaim', 'clearWin', 'askPin', 'celebrateStage', 'saveStage', 'renderCards', 'saveWin', 'celebrate',
      lift(PLAY, 'patName', 'play.html') + lift(PLAY, 'esc', 'play.html') + lift(PLAY, 'nameList', 'play.html') + lift(PLAY, 'noPrize', 'play.html') + lift(PLAY, 'paintRow2', 'play.html') +
      lift(PLAY, 'renderStageWin', 'play.html') + lift(PLAY, 'route', 'play.html') + 'return { on: function (m) { if(m.t==="winner"){' + wb + '} }, row2: paintRow2 };')(
      P, $p, PATTERN_NAMES, {}, false, function () {}, function () {}, function () {}, function () {}, function () {}, function () {}, function () {}, function () {}, function () {}, function () {});
    msgs.forEach(function (m) { f.on(m); });
    f.row2();
    return { P: P, $: $p };
  }
  KINDS.forEach(function (c) {
    var r = consoleKeep(c.p), typed = c.p.trim();
    show('console Keep playing, ' + c.k + ': ' + (c.none ? 'the screens are sent "" for the next prize' : 'the next prize goes exactly as before (the box, trimmed)') + ', and the stored prize is untouched',
         r.msg.t === 'winner' && r.msg.cont === true && r.msg.next === 'two' && r.msg.nextPrize === (c.none ? '' : typed) &&
         r.G.prize === (typed || 'the prize') && r.noted[0] === (typed || 'the prize') && r.G.prizesWon.length === 1 && r.G.prizesWon[0].prize === 'the prize', JSON.stringify([r.msg.nextPrize, r.G.prize]));
    // a phone that won the line hears Keep playing (this console, then an older console that sends the raw words)
    var newer = phone([r.msg], 'the prize');
    var older = phone([{ t: 'winner', pid: 'me', name: 'Ann', cardNo: 7, pattern: 'one', prize: c.p, cont: true, next: 'two', nextPrize: c.p }], 'the prize');
    var seeNew = newer.$('stageWin').innerHTML, seeOld = older.$('stageWin').innerHTML;
    show('bingo phone after Keep playing, ' + c.k + ': ' + (c.none ? 'no prize in the header (no label), none on "See the host to collect"' : 'the header shows the prize exactly as before'),
         c.none ? (newer.$('hdrPrize').textContent === '' && older.$('hdrPrize').textContent === '' && (older.P.prize === '' || (c.p === '' && older.P.prize === 'the prize')) && older.$('.vp-plabel').style.display === 'none' &&
                   !/<em>/.test(seeOld) && /See the host to collect\. Card #7\./.test(seeOld) && !/<em>/.test(seeNew))
                : (newer.$('hdrPrize').textContent === typed && older.$('hdrPrize').textContent === c.p.trim() && older.P.prize === c.p && newer.P.prize === typed &&
                   seeOld.indexOf(' <em>' + c.p.replace(/&/g, '&amp;') + '</em>') > 0),
         JSON.stringify([newer.$('hdrPrize').textContent, older.$('hdrPrize').textContent, seeOld]));
    // the game finishes on the next stage: the win card, and the earlier line on "You also won"
    var fin = phone([{ t: 'winner', pid: 'me', name: 'Ann', cardNo: 7, pattern: 'one', prize: c.p, cont: true, next: 'two', nextPrize: c.p },
                     { t: 'winner', pid: 'me', name: 'Ann', cardNo: 7, pattern: 'two', prize: c.p, cont: false }], 'the prize');
    var card = fin.$('wonPrize').textContent, also = fin.$('wonAlso').innerHTML;
    show('bingo phone win card and "You also won", ' + c.k + ': ' + (c.none ? 'empty, and no "(No prize)" beside the line' : 'the prize exactly as typed on both'),
         fin.P.won === true && /You also won <b>One line<\/b>/.test(also) &&
         (c.none ? (card === '' && !/\(/.test(also)) : (card === c.p && also.indexOf('(' + c.p.replace(/&/g, '&amp;') + ')') > 0)), JSON.stringify([card, also]));
  });
  // a stage win carried from before (saved on the phone with the raw words) and a saved win reloaded: shown through noPrize too
  var keep = phone([], 'No prize'); keep.P.stageWins = [{ pattern: 'one', prize: 'No prize this round', cardNo: 3 }];
  var rs = new Function('P', '$', 'PATTERN_NAMES', 'PATS', lift(PLAY, 'patName', 'play.html') + lift(PLAY, 'esc', 'play.html') + lift(PLAY, 'nameList', 'play.html') + lift(PLAY, 'noPrize', 'play.html') +
    lift(PLAY, 'renderStageWin', 'play.html') + 'return renderStageWin;')(keep.P, keep.$, { one: 'One line' }, {});
  rs();
  show('a line won earlier and saved with the raw words still says just "See the host to collect" (no "No prize this round")',
       /See the host to collect\. Card #3\./.test(keep.$('stageWin').innerHTML) && !/No prize/i.test(keep.$('stageWin').innerHTML), keep.$('stageWin').innerHTML);
  show('the bingo phone takes in every prize through noPrize: state, started, the stage prize, the next prize and a reloaded win; no bare "the prize" check is left',
       (PLAY.match(/if\(typeof m\.prize==="string"\) P\.prize=noPrize\(m\.prize\);/g) || []).length === 2 &&
       PLAY.indexOf('var stagePrize = (typeof m.prize==="string" && m.prize) ? noPrize(m.prize) : P.prize;') > 0 &&
       PLAY.indexOf('if(typeof m.nextPrize==="string" && m.nextPrize) P.prize=noPrize(m.nextPrize);') > 0 &&
       PLAY.indexOf('if(_w.prize) P.prize=noPrize(_w.prize);') > 0 &&
       !/P\.prize=m\.(next)?[pP]rize\b|[^t][!=]=="the prize"/.test(PLAY) && (PLAY.match(/[!=]=="the prize"/g) || []).length === 1);
  show('the console sends the next-prize box through wallPrize, and only through it',
       CON.indexOf('if(cont){ msg.next=nxt; if(nextPrize) msg.nextPrize=wallPrize(nextPrize); }') > 0 && !/msg\.nextPrize=nextPrize/.test(CON));
  show('the TV still paints the next prize only through shownPrize (it takes in nextPrize raw and shows it no other way)',
       (TV.match(/state\.prize=m\.nextPrize/g) || []).length === 2 && (TV.match(/shownPrize\(state\.prize\)/g) || []).length === 3 && (TV.match(/state\.prize\b/g) || []).length === 7);
})();

print('\n' + (ran - bad) + ' of ' + ran + ' checks passed');
if (bad) throw new Error('bingo new look: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
