/* THE REAL PHOTO TEST, the reading half (INBOX 371). tools/paper-photo-check.py turns each phone photo into the reader's ink
   channel (one byte a pixel) and writes a list; this reads every one with the REAL reader (venueplay/app/vp-sheetread.js) and
   prints one JSON line a photo. Never run on its own: run tools/paper-photo-check.py <folder>.

   jsc tools/paper-photo-read.js -- <list.json>   list = [{file, bin, w, h, round}] */
load('venueplay/app/vendor/jsQR-1.4.0.min.js');
load('venueplay/app/vp-papersheet.js');
load('venueplay/app/vp-sheetread.js');
var list = JSON.parse(readFile(arguments[0]));
if (arguments[1]) var EXTRA_OPTS = JSON.parse(arguments[1]);
list.forEach(function (it) {
  var g = readFile(it.bin, 'binary');
  var r;
  try { var o = { round: it.round, jsQR: jsQR, maxSide: 1600 }; (typeof EXTRA_OPTS !== 'undefined' ? Object.keys(EXTRA_OPTS) : []).forEach(function (k) { o[k] = EXTRA_OPTS[k]; });
  r = VPSheetRead.read({ w: it.w, h: it.h, gray: g }, o); }
  catch (e) { r = { ok: false, reason: 'error', say: String(e) }; }
  print(JSON.stringify({ file: it.file, ok: r.ok, reason: r.reason || '', dbg: r.dbg || '', say: r.say || '', code: r.code || '', layout: r.layout || '', sheet: r.sheet || null,
    quality: r.quality || null, ms: r.ms || 0, homog: r.homog || null, blockH: r.blockH || null,
    rows: (r.rows || []).map(function (x) { return { pos: x.pos, oc: x.oc, shift: x.shift, q: x.q, status: x.status, answer: x.answer, guess: x.guess, why: x.why, boxes: x.boxes }; }) }));
});
