/* The printed paper trivia sheet (rendered by Chrome in tools/paper-sheet-print-in-chrome.test.py, at 6 px a mm, the reader's ink
   channel), coloured in by a team and photographed by the drawn camera ten times, read by the REAL reader.
   jsc tools/paper-sheet-print-read.js -- <page.bin 1260x1782> <the code printed on it>   prints one JSON line */
load('venueplay/app/vendor/jsQR-1.4.0.min.js');
load('venueplay/app/vp-sheetread.js');
load('tools/paper-sheet-sim.js');
var raw = readFile(arguments[0], 'binary'), CODE = arguments[1];
var out = { read: 0, codes: 0, right: 0, check: 0, wrong: 0 };
for (var seed = 1; seed <= 10; seed++) {
  SIM.setSeed(seed);
  var pg = { w: 1260, h: 1782, v: new Float32Array(1260 * 1782) };
  for (var i = 0; i < pg.v.length; i++) pg.v[i] = raw[i] / 255;
  var rows = [];
  for (var q = 0; q < 10; q++) { var o = Math.floor(SIM.rnd() * 4); rows.push({ kind: SIM.rnd() < 0.1 ? 'blank' : 'fill', opt: o, opt2: (o + 1) % 4 }); }
  var round = 1 + Math.floor(SIM.rnd() * 4);
  SIM.mark(pg, 'A', round, rows, ['ballpoint', 'felt', 'pencil'][seed % 3], 'fill', 3);   // design 3: the small squares (INBOX 384)
  var cam = SIM.camera(pg, { W: 1200, H: 1600, cover: 0.85, rot: (seed % 4) * 90 + (SIM.rnd() * 10 - 5), tilt: SIM.rnd() * 0.25, bow: SIM.rnd() * 2,
    table: 0.3, light: 220, noise: 2.5, blur: 0.8 });
  var r = VPSheetRead.read({ w: cam.w, h: cam.h, gray: cam.gray }, { round: round, jsQR: jsQR });
  if (!r.ok) continue;
  out.read++;
  if (r.code === CODE) out.codes++;
  r.rows.forEach(function (row, k) {
    var t = SIM.truth(rows[k]);
    if (row.status === 'check') out.check++;
    else if (row.status === t.want && (t.want !== 'one' || row.answer === t.answer)) out.right++;
    else out.wrong++;
  });
}
print(JSON.stringify(out));
