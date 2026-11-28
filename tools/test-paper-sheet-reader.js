/* THE PAPER TRIVIA SHEET READER, RUN ON DRAWN PHOTOS, WITH ACCURACY BY CONDITION (INBOX 371, 13 Nov 2026).

   The REAL reader (venueplay/app/vp-sheetread.js) reads photos drawn by tools/paper-sheet-sim.js from the REAL sheet geometry
   (venueplay/app/vp-papersheet.js): clean, faint pencil, part-coloured, two boxes, a box crossed out, ticks and crosses, smudges,
   colour half outside the box, skewed and bowed, upside down, low light, out of focus, far away, and everything at once.

   For every question it scores one of three:
     right    the reader decided on its own and it is what the team marked
     check    the reader asked the host (the confirm screen shows the crop): the host's tap saves it, nothing is lost
     WRONG    the reader decided on its own and it is NOT what the team marked: the one that matters, it would reach the board
              unless the host spots it on the confirm screen
   A sheet it cannot read at all (corners or code) is counted apart: the phone says "try again" and nothing is scored.

   The gate (fast, 4 photos a condition) holds the line: clean 99 percent+ right, never WRONG on clean, faint, partial, upside down
   or far away, every sheet's code read on clean photos, and a WRONG rate under 1 percent across everything.
   The full report: jsc tools/test-paper-sheet-reader.js -- --full 40 [--json FILE]   (40 photos a condition = 5,600+ questions)

   Run: jsc tools/test-paper-sheet-reader.js   (from the repo root) */
load('venueplay/app/vendor/jsQR-1.4.0.min.js');
load('venueplay/app/vp-sheetread.js');
load('tools/paper-sheet-sim.js');

var args = typeof arguments !== 'undefined' ? arguments : [];
var PER = 4, JSONOUT = '', ONLY = '', DESIGN = 3, MARK = 'fill';   // design 3 (INBOX 384) is what prints now
for (var a = 0; a < args.length; a++) {
  if (args[a] === '--full') PER = parseInt(args[a + 1], 10) || 40;
  if (args[a] === '--json') JSONOUT = args[a + 1];
  if (args[a] === '--only') ONLY = args[a + 1];
  if (args[a] === '--design') DESIGN = parseInt(args[a + 1], 10) || 3;
  if (args[a] === '--mark') MARK = args[a + 1];
}
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra ? '   -> ' + extra : '')); if (!c) bad++; }

/* One question's outcome. t = the truth, r = the reader's row. */
function judge(t, r) {
  if (r.status === 'check') return 'check';
  if (r.status === t.want) {
    if (t.want === 'one') return r.answer === t.answer ? 'right' : 'wrong';
    return 'right';
  }
  if (t.alsoOk.indexOf(r.status) >= 0) {
    if (r.status === 'one') return r.answer === t.answer ? 'right' : 'wrong';
    return 'right';
  }
  return 'wrong';
}

var table = {}, wrongs = [], t0 = Date.now();
SIM.CONDITIONS.forEach(function (cond) {
  if (ONLY && cond !== ONLY) return;
  var T = table[cond] = { sheets: 0, unread: 0, code_ok: 0, q: 0, right: 0, check: 0, wrong: 0, ms: 0, reasons: {}, says: {}, dimRead: 0 };
  for (var i = 0; i < PER; i++) {
    var c = SIM.makeCase(cond, i, { design: DESIGN, mark: MARK });
    var r = VPSheetRead.read(c.img, { round: c.round, jsQR: jsQR });
    T.sheets++; T.ms += r.ms || 0;
    if (!r.ok) { T.unread++; T.reasons[r.reason] = (T.reasons[r.reason] || 0) + 1; T.says[r.say] = (T.says[r.say] || 0) + 1; continue; }
    if (r.quality && (r.quality.paper < 85 || r.quality.contrast < 70)) T.dimRead++;   // a photo this dim must have been refused (the flash line), never read
    if (r.code === c.code) T.code_ok++;
    c.truth.forEach(function (t, k) {
      var row = r.rows[k], j = judge(t, row);
      T.q++; T[j]++;
      if (j === 'wrong') wrongs.push({ cond: cond, i: i, q: k + 1, kind: c.rows[k].kind, opt: c.rows[k].opt, opt2: c.rows[k].opt2, got: row.status, answer: row.answer, boxes: row.boxes });
    });
  }
});
function pc(n, d) { return d ? (100 * n / d).toFixed(1) : '-'; }
print('\nphotos a condition: ' + PER + '   (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
print('condition          sheets unread code   questions  right%  check%  WRONG%   ms/sheet');
var all = { q: 0, right: 0, check: 0, wrong: 0, sheets: 0, unread: 0 };
Object.keys(table).forEach(function (k) {
  var T = table[k];
  all.q += T.q; all.right += T.right; all.check += T.check; all.wrong += T.wrong; all.sheets += T.sheets; all.unread += T.unread;
  print((k + '                  ').slice(0, 18) + ' ' + ('   ' + T.sheets).slice(-5) + ' ' + ('     ' + T.unread).slice(-6) + ' ' + ('    ' + T.code_ok).slice(-4) + '   ' +
    ('       ' + T.q).slice(-9) + '  ' + ('     ' + pc(T.right, T.q)).slice(-6) + '  ' + ('     ' + pc(T.check, T.q)).slice(-6) + '  ' + ('     ' + pc(T.wrong, T.q)).slice(-6) +
    '   ' + ('      ' + Math.round(T.ms / Math.max(1, T.sheets - T.unread))).slice(-6) + (T.unread ? '   unread: ' + JSON.stringify(T.reasons) : ''));
});
print('ALL                ' + ('   ' + all.sheets).slice(-5) + ' ' + ('     ' + all.unread).slice(-6) + '        ' + ('       ' + all.q).slice(-9) + '  ' +
  ('     ' + pc(all.right, all.q)).slice(-6) + '  ' + ('     ' + pc(all.check, all.q)).slice(-6) + '  ' + ('     ' + pc(all.wrong, all.q)).slice(-6));
if (wrongs.length) { print('\nWRONG (first 12):'); wrongs.slice(0, 12).forEach(function (w) { print('  ' + JSON.stringify(w)); }); }
if (JSONOUT && typeof writeFile === 'function') writeFile(JSONOUT, JSON.stringify({ per: PER, table: table, wrongs: wrongs, thresholds: VPSheetRead.T }, null, 1));
else if (JSONOUT) print('JSON:' + JSON.stringify({ per: PER, table: table, wrongs: wrongs.slice(0, 200), thresholds: VPSheetRead.T }));

print('\nthe line the gate holds');
function T_(k) { return table[k] || { q: 0, right: 0, wrong: 0, sheets: 0, unread: 0, code_ok: 0 }; }
if (!ONLY) {
  show('clean photos: 99 percent or more of questions read right on their own', T_('clean').q > 0 && T_('clean').right / T_('clean').q >= 0.99, pc(T_('clean').right, T_('clean').q) + '%');
  show('clean photos: every sheet read, every code read', T_('clean').unread === 0 && T_('clean').code_ok === T_('clean').sheets);
  ['clean', 'faint', 'partial', 'upside_down', 'far_away', 'outside_box'].forEach(function (k) {
    show(k.replace('_', ' ') + ': never a WRONG answer reaching the confirm screen as sure', T_(k).wrong === 0, T_(k).wrong + ' wrong');
  });
  show('everything together: WRONG under 1 percent of questions', all.q > 0 && all.wrong / all.q < 0.01, pc(all.wrong, all.q) + '%');
  // a photo too dark to read is not "unreadable": the phone asks for the flash (INBOX 394), counted in the check below
  show('every condition: at least 3 in 4 photos readable (the phone asks for another photo, or the flash, for the rest)', Object.keys(table).every(function (k) { return table[k].unread - (table[k].reasons.too_dark || 0) <= table[k].sheets / 4; }));
  var FLASH = 'Too dark to read. Turn on the flash and take it again.';
  show('INBOX 394 low light: a photo too dim to read marks gets the flash line, none is read, none gets a wrong mark', T_('low_light').wrong === 0 && T_('everything_hard').wrong === 0 && T_('low_light').dimRead === 0 && T_('everything_hard').dimRead === 0 && T_('low_light').unread > 0 &&
    Object.keys(T_('low_light').says).every(function (k) { return k === FLASH; }) && Object.keys(T_('everything_hard').says).every(function (k) { return k === FLASH; }),
    JSON.stringify(T_('low_light').says) + ' dim read: ' + (T_('low_light').dimRead + T_('everything_hard').dimRead));
  show('INBOX 394 light ink counts: a grey Sharpie, a light touch and a pencil are read, 90 percent or more right, none wrong', ['sharpie', 'light_touch', 'pencil'].every(function (k) { return T_(k).q > 0 && T_(k).wrong === 0 && T_(k).right / T_(k).q >= 0.9; }),
    ['sharpie', 'light_touch', 'pencil'].map(function (k) { return k + ' ' + pc(T_(k).right, T_(k).q) + '%'; }).join(', '));
  show('INBOX 394 ticks and crosses count: a tick or a cross on a colour-in sheet is that answer, 95 percent or more right, none wrong', T_('other_way').q > 0 && T_('other_way').wrong === 0 && T_('other_way').right / T_('other_way').q >= 0.95, pc(T_('other_way').right, T_('other_way').q) + '%');
  show('INBOX 394 any way up: a sheet photographed upside down is read, 95 percent or more right, none wrong', T_('upside_down').unread === 0 && T_('upside_down').wrong === 0 && T_('upside_down').right / T_('upside_down').q >= 0.95, pc(T_('upside_down').right, T_('upside_down').q) + '%');
  show('INBOX 394 a corner square cut off, torn or under a hand: the sheet is still found and read, 90 percent or more right, none wrong', T_('cut_corner').unread === 0 && T_('cut_corner').wrong === 0 && T_('cut_corner').right / T_('cut_corner').q >= 0.9, pc(T_('cut_corner').right, T_('cut_corner').q) + '%, unread ' + T_('cut_corner').unread);
}

/* THE QUICKER MARKS (INBOX 379): a tick sheet and a small-box sheet, 2 drawn photos a condition each (the full report:
   --full 40 --mark tick | small). The line: clean photos right, no WRONG where the photo is good, WRONG rare everywhere. */
function quick(mark, design) {
  var T = {}, all = { q: 0, right: 0, check: 0, wrong: 0 };
  SIM.CONDITIONS.forEach(function (cond) {
    var t = T[cond] = { q: 0, right: 0, check: 0, wrong: 0, unread: 0, sheets: 0 };
    for (var i = 0; i < 2; i++) {
      var c = SIM.makeCase(cond, i, { mark: mark, design: design }), r = VPSheetRead.read(c.img, { round: c.round, jsQR: jsQR });
      t.sheets++;
      if (!r.ok) { t.unread++; continue; }
      if (r.mark !== mark) { t.q += 99; t.wrong += 99; continue; }   // the code's letter must say how this sheet is marked
      c.truth.forEach(function (tr, k) { var j = judge(tr, r.rows[k]); t.q++; t[j]++; all.q++; all[j]++; });
    }
  });
  return { T: T, all: all };
}
if (!ONLY && MARK === 'fill' && PER <= 4) {
  [['tick', 'a tick sheet', 3], ['small', 'a small-box sheet (design 2)', 2], ['fill', 'a design 2 colour-in sheet', 2]].forEach(function (mk) {
    var Q = quick(mk[0], mk[2]), T = Q.T;
    print('\n' + mk[1] + ' (2 photos a condition): right ' + pc(Q.all.right, Q.all.q) + '%, check ' + pc(Q.all.check, Q.all.q) + '%, WRONG ' + pc(Q.all.wrong, Q.all.q) + '%');
    show(mk[1] + ': clean photos, 99 percent or more read right on their own', T.clean.q > 0 && T.clean.right / T.clean.q >= 0.99, pc(T.clean.right, T.clean.q) + '%');
    show(mk[1] + ': the phone reads the mark from the code (every photo knows how its sheet is marked)', Object.keys(T).every(function (k) { return T[k].wrong < 99; }));
    ['clean', 'upside_down', 'outside_box', 'other_way', 'two_marks', 'crossed_out', 'highlighter', 'fat_felt'].forEach(function (k) {
      show(mk[1] + ', ' + k.replace('_', ' ') + ': never a WRONG answer as sure', T[k].wrong === 0, T[k].wrong + ' wrong');
    });
    show(mk[1] + ': WRONG under 2 percent across every condition', Q.all.q > 0 && Q.all.wrong / Q.all.q < 0.02, pc(Q.all.wrong, Q.all.q) + '%');
  });
}

/* DESIGN 3 prints the question's number faintly in every box. It must never count as a mark: a round where a team marks
   NOTHING reads as nothing in every row, and a clean round reads as itself. */
if (!ONLY && PER <= 4) {
  var blankRight = 0, blankRows = 0, clean3 = { q: 0, right: 0 };
  for (var bi = 0; bi < 3; bi++) {
    var cb = SIM.makeCase('clean', 100 + bi, { mark: 'fill', design: 3 });
    cb.rows.forEach(function (r) { r.kind = 'blank'; });
    // draw the page again with no marks at all: makeCase marks first, so rebuild the photo from a fresh page
    SIM.setSeed(777 + bi);
    var pg = SIM.page(cb.layout, cb.code, { design: 3, mark: 'fill' }), cam = SIM.camera(pg, { W: 1200, H: 1600, cover: 0.85, rot: bi * 90, tilt: 0.1, bow: 1, table: 0.3, light: 220, noise: 2.5, blur: 0.8 });
    var rb = VPSheetRead.read({ w: cam.w, h: cam.h, gray: cam.gray }, { round: cb.round, jsQR: jsQR });
    if (rb.ok) rb.rows.forEach(function (row) { blankRows++; if (row.status === 'blank') blankRight++; });
  }
  show('design 3: the faint question number in every box is never a mark (an unmarked round reads "nothing" in every row)', blankRows > 0 && blankRight === blankRows, blankRight + ' of ' + blankRows);
}

print('\nthe rules for a row, on their own');
var M = function (L, cover, mean) { return { L: L, cover: cover, mean: mean }; };
var E = M(0.03, 0, 0.01), F = M(1, 0.95, 0.85), FAINT = M(0.3, 0.9, 0.25), TICK = M(0.9, 0.22, 0.18);
var d1 = VPSheetRead.decideRow([E, F, E, E]);
show('one box coloured: that answer, decided', d1.status === 'one' && d1.answer === 1);
show('nothing coloured: no answer, decided', VPSheetRead.decideRow([E, E, E, E]).status === 'blank');
show('two boxes coloured: "two" (the printed rule, no point)', VPSheetRead.decideRow([F, E, F, E]).status === 'two');
var dt = VPSheetRead.decideRow([E, E, TICK, E]);
show('a tick or a cross: the host checks it, with the ticked box as the guess', dt.status === 'check' && dt.guess === 2);
show('a faint pencil fill is still a fill', VPSheetRead.decideRow([E, E, E, FAINT]).status === 'one');
show('a fill plus a clearly inked second box: the host checks it', VPSheetRead.decideRow([F, M(0.6, 0.5, 0.45), E, E]).status === 'check');
var X = { L: 0.47, cover: 0.79, mean: 0.32, gaps: 0.05 };   // a soft photo of a cross: dark in the middle, light at all four sides
show('a box dark in the middle but light at all four sides (a blurred cross) is never called coloured in', VPSheetRead.boxState(X, 0) !== 'filled');
var FF = M(0.3, 0.9, 0.25), FAINT2 = M(0.12, 0.4, 0.11);
show('a faint fill with a second box inked almost as much: the host checks it', VPSheetRead.decideRow([FF, FAINT2, E, E]).status === 'check');
show('a soft photo: an empty box whose outline blurs in a little is still empty', VPSheetRead.decideRow([F, M(0.12, 0.35, 0.08), E, E]).status === 'one');

// the quicker marks' row rules: m = {L, cover (the box's own paper), mean, mid (line ink in the middle), lL (darkest above paper)}
var K = function (mid, lL, cover, mean) { return { L: lL + (cover || 0), cover: cover || 0, mean: mean != null ? mean : mid, mid: mid, lL: lL, line: mid }; };
var KE = K(0.002, 0.03), KT = K(0.12, 0.8), KF = K(0.002, 0.02, 0.85, 0.85), KW = K(0.004, 0.12, 0.1, 0.12), KC = K(0.1, 0.6), KP = K(0.02, 0.14);
show('tick sheet: a tick in one box, the others clean: that answer', (function () { var d = VPSheetRead.decideRow([KE, KT, KE, KE], 0, 'tick'); return d.status === 'one' && d.answer === 1; })());
show('tick sheet: nothing: no answer', VPSheetRead.decideRow([KE, KE, KE, KE], 0, 'tick').status === 'blank');
show('tick sheet: two ticks: "two" (no point)', VPSheetRead.decideRow([KT, KE, KT, KE], 0, 'tick').status === 'two');
show('tick sheet: a box coloured in is an answer too (any clear mark counts)', (function () { var d = VPSheetRead.decideRow([KE, KE, KF, KE], 0, 'tick'); return d.status === 'one' && d.answer === 2; })());
show('tick sheet: a tick beside a grey smudge with no line in it: the tick', (function () { var d = VPSheetRead.decideRow([KW, KT, KE, KE], 0, 'tick'); return d.status === 'one' && d.answer === 1; })());
show('tick sheet: a slip of the pen clipping a corner of a second box: the host checks, never "two"', VPSheetRead.decideRow([K(0.02, 0.6), KT, KE, KE], 0, 'tick').status === 'check');
show('tick sheet: a faint pencil tick alone: the host checks it, never "no answer"', (function () { var d = VPSheetRead.decideRow([KE, KE, KE, KP], 0, 'tick'); return d.status === 'check' && d.guess === 3; })());
show('small-box sheet: a filled box beside a thin line through another: the host checks', VPSheetRead.decideRow([KF, KC, KE, KE], 0, 'small').status === 'check');

if (bad) { print('\n' + bad + ' FAILED of ' + ran); throw new Error('paper sheet reader: ' + bad + ' failed'); }
print('\nALL ' + ran + ' CHECKS PASSED');
