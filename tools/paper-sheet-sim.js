/* A RIG, not a test. TEST PHOTOS OF PAPER TRIVIA ANSWER SHEETS (INBOX 371, 13 Nov 2026).

   Nobody here can photograph a real sheet, so this draws the photos: the printed sheet from the SAME geometry it is printed from
   (venueplay/app/vp-papersheet.js), a team's pen on it, then a phone camera looking at it. Every random choice comes from a
   seeded generator, so a run is the same run every time.

   The pen: colour-in strokes (zig-zag hatching, gaps, overshoot past the box), at a darkness for the pen (ballpoint, felt tip,
   pencil, a faint pencil), ticks, crosses, a coloured box crossed out, two boxes coloured, a light smudge, a fill half outside
   its box.
   The camera: the sheet turned (any way up), tilted (perspective), bowed (paper is never flat), at 55 to 92 percent of the frame,
   on a dark or light table, lit unevenly (a shadow across it, a vignette), low light with sensor noise, out of focus.

   Values are the reader's INK CHANNEL (min of R, G and B), 0 black to 1 paper white; the camera writes 0..255 bytes.
   Used by tools/test-paper-sheet-reader.js (the accuracy report) and tools/paper-sheet-sim-png.js (pictures to look at). */
var window = this, self = this;
load('venueplay/app/vendor/qrcode-1.4.4.min.js');
load('venueplay/app/vp-papersheet.js');
var S = VPPaperSheet;

var SIM = (function () {
  var seed = 1;
  function rnd() { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9E3779B9) >>> 0; seed = (seed ^ (seed >>> 13)) >>> 0; return seed / 4294967296; }
  function setSeed(s) { seed = (s * 2654435761) >>> 0 || 1; for (var i = 0; i < 5; i++) rnd(); }
  function U(a, b) { return a + (b - a) * rnd(); }
  function N() { var u = 1 - rnd(), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }

  var PPM = 6;   // page raster: 6 px a mm (1260 x 1782)
  function rect(pg, x, y, w, h, v) {
    var x0 = Math.max(0, Math.round(x * PPM)), x1 = Math.min(pg.w, Math.round((x + w) * PPM)), y0 = Math.max(0, Math.round(y * PPM)), y1 = Math.min(pg.h, Math.round((y + h) * PPM));
    for (var yy = y0; yy < y1; yy++) for (var xx = x0; xx < x1; xx++) pg.v[yy * pg.w + xx] = v;
  }
  function frame(pg, x, y, w, h, t, v) { rect(pg, x, y, w, t, v); rect(pg, x, y + h - t, w, t, v); rect(pg, x, y, t, h, v); rect(pg, x + w - t, y, t, h, v); }
  // "text": a run of glyph-like dark blocks, so the camera sees something like type where type is printed
  function text(pg, x, y, w, h, v) {
    var cx = x;
    while (cx < x + w) { var gw = Math.min(h * U(0.35, 0.7), x + w - cx); rect(pg, cx, y + h * U(0, 0.25), gw, h * U(0.6, 1), v); cx += gw + h * U(0.12, 0.3); if (rnd() < 0.12) cx += h * 0.5; }
  }
  /* The printed page (ink channel). Colours: pink #FF1F8E -> 0.12, black 0.06, yellow #FFD43B -> 0.23, cream 0.92, line grey 0.85,
     soft grey tiles 0.925, the scan cell 0.955. opt.design: 2 (the cards V2 look, INBOX 379; default) or 1 (13 Nov, already
     printed). opt.mark: fill | tick | small (the box size). */
  function page(layout, code, opt) {
    opt = opt || {};
    var w = S.PAGE.w * PPM, h = S.PAGE.h * PPM, pg = { w: w, h: h, v: new Float32Array(w * h) };
    var black = opt.toner != null ? opt.toner : 0.07, design = opt.design || 2, M = S.boxOf(S.markOf(opt.mark), design), v1head = design === 1 || design === 3;
    pg.v.fill(1);
    S.FIDS.forEach(function (f, k) { if (opt.hideFid !== k) rect(pg, f.x, f.y, S.FID, S.FID, black); });   // hideFid: a corner square cut off, torn or under a hand (INBOX 394)
    var HD = S.HEAD;
    if (v1head) {
      rect(pg, HD.x, HD.y, HD.numX - HD.x, HD.h, black);
      text(pg, HD.x + 6, HD.y + 5, 34, 5, 0.95);            // logo
      text(pg, HD.x + 6, HD.y + 13, 52, 17, 0.97);          // TRIVIA
      text(pg, HD.x + 6, HD.y + 34, 40, 5, 0.6);            // hosted by Sam
      rect(pg, HD.numX, HD.y, HD.numW, HD.h, 0.12);
      text(pg, HD.numX + 9, HD.y + 5, 16, 3.5, black); text(pg, HD.numX + 6, HD.y + 12, 22, 22, black);
      frame(pg, HD.qrBoxX, HD.y, HD.x + HD.w - HD.qrBoxX, HD.h, 0.6, black);
    } else {
      var F = S.DESIGNS[2].head, R2 = S.DESIGNS[2].rule;
      rect(pg, HD.qrBoxX, F.y, F.x + F.w - HD.qrBoxX, F.h, 0.955);
      rect(pg, HD.qr.x - 1.4, F.y + F.fw, HD.qr.s + 2.8, HD.qr.y + HD.qr.s + 1.4 - F.y - F.fw, 1);
      frame(pg, F.x, F.y, F.w, F.h, F.fw, black);
      rect(pg, HD.numX - F.fw / 2, F.y, F.fw, F.h, black); rect(pg, HD.qrBoxX - F.fw / 2, F.y, F.fw, F.h, black);
      text(pg, F.x + 6, F.y + 4.5, 40, 3.2, 0.4);           // Trivia hosted by Sam
      text(pg, F.x + 6, F.y + 10, 72, 13, black);          // ANSWER SHEET
      text(pg, F.x + 6, F.y + 33, 22, 3.6, black); rect(pg, F.x + 32, F.y + 38.5, 75, 0.35, black);   // Team name ____
      text(pg, HD.numX + 6, F.y + 8, 22, 22, 0.12);         // the pink number
      text(pg, HD.numX + 7, F.y + 34, 20, 2.6, 0.4);
      text(pg, HD.qrBoxX + 12, HD.qr.y + HD.qr.s + 2.8, 14, 2.4, black);
      frame(pg, R2.x, R2.y, R2.w, R2.h, S.DESIGNS[2].frame, black);
      rect(pg, R2.x + R2.w - 46, R2.y + 0.9, 45.1, R2.h - 1.8, 0.955); rect(pg, R2.x + R2.w - 46, R2.y, 0.9, R2.h, black);
      text(pg, R2.x + 5, R2.y + 7, 125, 3, 0.25); text(pg, R2.x + 5, R2.y + 12, 125, 3, 0.25); text(pg, R2.x + 5, R2.y + 17, 70, 3, 0.25);
      frame(pg, R2.x + R2.w - 24, R2.y + 11, 10, 5.2, 0.45, black); rect(pg, R2.x + R2.w - 23, R2.y + 12, 8, 3.2, 0.2);
    }
    var q = QRCode.create(code, { errorCorrectionLevel: S.QR_LEVEL }), n = q.modules.size, ms = HD.qr.s / n;
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.modules.data[r * n + c]) rect(pg, HD.qr.x + c * ms, HD.qr.y + r * ms, ms + 0.02, ms + 0.02, black);
    if (v1head) {
      text(pg, HD.qrBoxX + 10, HD.qr.y + HD.qr.s + 2.4, 18, 2.2, 0.35);
      text(pg, S.TEAM.x, S.TEAM.y + 3, 25, 4, black); rect(pg, S.TEAM.x + 27, S.TEAM.lineY - 0.35, S.TEAM.w - 27, 0.35, black);
      frame(pg, S.RULE.x, S.RULE.y, S.RULE.w, S.RULE.h, 0.5, black);
      text(pg, S.RULE.x + 4, S.RULE.y + 3.5, 140, 3, 0.25); text(pg, S.RULE.x + 4, S.RULE.y + 8.5, 130, 3, 0.25);
      rect(pg, S.RULE.x + S.RULE.w - 14, S.RULE.y + 6, 10, 5.2, 0.2);
    }
    var B = S.BLOCK, bandV = [0.12, black, 0.23, 0.92], fw = S.DESIGNS[design].frame;
    S.blocks(layout).forEach(function (b) {
      if (design === 1) {
        frame(pg, b.x, b.y, B.w, B.h, 0.5, black);
        rect(pg, b.x + 0.5, b.y + 0.5, B.w - 1, B.band - 0.5, bandV[(b.round - 1) % 4]);
        text(pg, b.x + 4, b.y + 3, 26, 6.5, b.round % 4 === 2 ? 0.97 : black);
      } else {
        frame(pg, b.x, b.y, B.w, B.h, fw, black);
        rect(pg, b.x, b.y, B.w, B.band, black);
        text(pg, b.x + 4.5, b.y + 2.4, 24, 7, 0.97); text(pg, b.x + 58, b.y + 4.8, 24, 2.4, 0.97);
      }
      for (var o = 0; o < 4; o++) text(pg, b.x + B.boxCx[o] - 1, b.y + B.band + 1.5, 2, 2.6, black);
      for (var rr = 0; rr < 10; rr++) {
        var ry = b.y + B.rowTop + rr * B.rowH, cy = ry + B.rowH / 2;
        if (design === 1) {
          if (rr > 0) rect(pg, b.x + 2.5, ry, B.w - 5, 0.2, 0.85);
          text(pg, b.x + B.numX, ry + 1.4, (b.qFrom + rr) >= 10 ? 5 : 2.4, 3.6, black);
        } else {
          if (design === 3 && rr > 0) rect(pg, b.x + 2.5, ry, B.w - 5, 0.25, 0.89);   // the faint line between rows
          rect(pg, b.x + fw + 2.4, cy - 2.6, 11.5, 5.2, 0.925);
          text(pg, b.x + fw + 6.5, cy - 1.6, (b.qFrom + rr) >= 10 ? 4.4 : 2.2, 3.2, black);
        }
        var bw = design === 1 ? B.boxW : M.w, bh = design === 1 ? B.boxH : M.h;
        for (var o2 = 0; o2 < 4; o2++) {
          frame(pg, b.x + B.boxCx[o2] - bw / 2, cy - bh / 2, bw, bh, 0.45, black);
          if (design === 3) digits(pg, b.qFrom + rr, b.x + B.boxCx[o2], cy, 0.81);   // the question's number, faint, in every box
        }
      }
    });
    if (design === 1) { text(pg, 14, 278.5, 70, 2.6, 0.35); text(pg, 175, 278.3, 20, 3, black); }
    else { text(pg, 18, 278.6, 80, 2.8, 0.4); text(pg, 170, 278.3, 22, 3.2, black); }
    return pg;
  }

  /* A number drawn the same way every time (seven segments, 3.2 mm tall, 0.45 mm strokes), centred on (cx, cy): the faint question
     number design 3 prints inside each box. Identical in the four boxes of a row, like the print. */
  var SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  function digits(pg, n, cx, cy, v) {
    var str = String(n), w = 1.7, h = 3.2, t = 0.45, gap = 0.5, tot = str.length * w + (str.length - 1) * gap, x0 = cx - tot / 2, y0 = cy - h / 2;
    for (var k = 0; k < str.length; k++) {
      var x = x0 + k * (w + gap), sg = SEG[str[k]];
      function on(c) { return sg.indexOf(c) >= 0; }
      if (on('a')) rect(pg, x, y0, w, t, v);
      if (on('g')) rect(pg, x, y0 + h / 2 - t / 2, w, t, v);
      if (on('d')) rect(pg, x, y0 + h - t, w, t, v);
      if (on('f')) rect(pg, x, y0, t, h / 2, v);
      if (on('b')) rect(pg, x + w - t, y0, t, h / 2, v);
      if (on('e')) rect(pg, x, y0 + h / 2, t, h / 2, v);
      if (on('c')) rect(pg, x + w - t, y0 + h / 2, t, h / 2, v);
    }
  }
  // A pen stroke along a polyline, width wmm, ink darkness a (0..1).
  function stroke(pg, pts, wmm, a) {
    var hw = wmm * PPM / 2;
    for (var i = 0; i + 1 < pts.length; i++) {
      var ax = pts[i].x * PPM, ay = pts[i].y * PPM, bx = pts[i + 1].x * PPM, by = pts[i + 1].y * PPM;
      var x0 = Math.max(0, Math.floor(Math.min(ax, bx) - hw - 1)), x1 = Math.min(pg.w - 1, Math.ceil(Math.max(ax, bx) + hw + 1));
      var y0 = Math.max(0, Math.floor(Math.min(ay, by) - hw - 1)), y1 = Math.min(pg.h - 1, Math.ceil(Math.max(ay, by) + hw + 1));
      var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        var t = ((x - ax) * dx + (y - ay) * dy) / L2; t = t < 0 ? 0 : (t > 1 ? 1 : t);
        var ex = ax + t * dx - x, ey = ay + t * dy - y, d = Math.sqrt(ex * ex + ey * ey);
        var cov = d <= hw - 0.5 ? 1 : (d >= hw + 0.5 ? 0 : hw + 0.5 - d);
        if (cov > 0) { var k = y * pg.w + x; pg.v[k] = Math.max(1 - a * 1.15, pg.v[k] * (1 - a * cov)); }
      }
    }
  }
  /* Colouring a box in. cover 0..1 (how much of it the hatching reaches), a darkness, overshoot mm past the edges, the pen's line. */
  function fill(pg, b, a, cover, over, shift, wpen) {
    var sx = shift ? shift.x : 0, sy = shift ? shift.y : 0;
    var x0 = b.x + 0.4 - over + sx, x1 = b.x + b.w - 0.4 + over + sx, y0 = b.y + 0.4 - over * 0.6 + sy, y1 = b.y + b.h - 0.4 + over * 0.6 + sy;
    var wmm = wpen || U(0.45, 1.0), gap = wmm * U(0.55, 1.05) / Math.max(0.25, cover);
    var horiz = rnd() < 0.5, pts = [];
    if (horiz) { for (var y = y0, k = 0; y <= y1; y += gap, k++) { var j = U(-0.4, 0.4) * over; pts.push(k % 2 ? { x: x1 + j, y: y } : { x: x0 + j, y: y }); pts.push(k % 2 ? { x: x0 + j, y: y + gap * 0.5 } : { x: x1 + j, y: y + gap * 0.5 }); } }
    else { for (var x = x0, k2 = 0; x <= x1; x += gap, k2++) { pts.push(k2 % 2 ? { x: x + U(-0.3, 0.3), y: y1 } : { x: x + U(-0.3, 0.3), y: y0 }); } }
    // a partial fill stops part way
    if (cover < 0.9) pts = pts.slice(0, Math.max(3, Math.round(pts.length * (0.45 + cover * 0.5))));
    stroke(pg, pts, wmm, a);
    if (rnd() < 0.5 && cover >= 0.9) stroke(pg, [{ x: x0, y: (y0 + y1) / 2 }, { x: x1, y: (y0 + y1) / 2 + U(-0.5, 0.5) }], wmm * 1.3, a);
  }
  /* A tick: the short arm, then the long one up past the top. size 0..1 (a small tick is 0.6), a hand that is never exact. */
  function tick(pg, b, a, w, size, shift) {
    var k = size || 1, sx = shift ? shift.x : 0, sy = shift ? shift.y : 0, cx = b.x + b.w * U(0.42, 0.55) + sx, cy = b.y + b.h * 0.5 + sy, s = Math.min(b.w * 0.8, b.h * 1.5) * k;   // a big tick: its tip a little past the top of the box
    stroke(pg, [{ x: cx - s * U(0.22, 0.3), y: cy + s * U(0.0, 0.08) }, { x: cx - s * U(0.06, 0.12), y: cy + s * U(0.24, 0.32) }, { x: cx + s * U(0.24, 0.38), y: cy - s * U(0.3, 0.5) }], w || U(0.45, 0.8), a);
  }
  // one line corner to corner (a lotto ticket's stroke), a little past the box or a little short of it
  function slash(pg, b, a, w, size, shift) {
    var k = size || 1, sx = shift ? shift.x : 0, sy = shift ? shift.y : 0, m = U(-0.6, 1.2) * k, cx = b.x + b.w / 2 + sx, cy = b.y + b.h / 2 + sy, hw = (b.w / 2) * k * U(0.75, 1), hh = (b.h / 2) * k * U(0.9, 1.15);
    var up = rnd() < 0.8;   // most people draw / ; some draw a steep upright stroke
    if (up) stroke(pg, [{ x: cx - hw - m * 0.5, y: cy + hh + m * 0.3 }, { x: cx + hw + m * 0.5, y: cy - hh - m * 0.3 }], w || U(0.45, 0.8), a);
    else stroke(pg, [{ x: cx + U(-1, 1), y: cy + hh + m }, { x: cx + U(-1, 1), y: cy - hh - m }], w || U(0.45, 0.8), a);
  }
  function cross(pg, b, a, w) { var ww = w || U(0.45, 0.8), m = U(-0.3, 0.6); stroke(pg, [{ x: b.x - m, y: b.y - m * 0.5 }, { x: b.x + b.w + m, y: b.y + b.h + m * 0.5 }], ww, a); stroke(pg, [{ x: b.x + b.w + m, y: b.y - m * 0.5 }, { x: b.x - m, y: b.y + b.h + m * 0.5 }], ww, a); }
  // a highlighter or a fat felt: one swipe along the box (a chisel tip is 4 to 5 mm)
  function swipe(pg, b, a, w, size, shift) {
    var k = size || 1, sx = shift ? shift.x : 0, sy = shift ? shift.y : 0, y = b.y + b.h / 2 + U(-0.6, 0.6) + sy, o = U(-0.5, 1.5);
    stroke(pg, [{ x: b.x - o + sx + b.w * (1 - k) / 2, y: y + U(-0.4, 0.4) }, { x: b.x + b.w + o + sx - b.w * (1 - k) / 2, y: y + U(-0.4, 0.4) }], w, a);
  }
  // a quick scribble: three to five zig-zags, done in a second
  function scribble(pg, b, a, w, size, shift) {
    var k = size || 1, sx = shift ? shift.x : 0, sy = shift ? shift.y : 0, n = 3 + Math.floor(rnd() * 3), pts = [], o = U(0, 0.8);
    var x0 = b.x - o + sx, x1 = b.x + b.w * k + o + sx, y0 = b.y + 0.5 + sy, y1 = b.y + b.h * k - 0.5 + sy;
    for (var i = 0; i <= n; i++) { var y = y0 + (y1 - y0) * i / n + U(-0.4, 0.4); pts.push({ x: (i % 2 ? x1 : x0) + U(-0.6, 0.6), y: y }); }
    stroke(pg, pts, w || U(0.45, 0.8), a);
  }
  // a dot: the pen pressed and turned, about 2 to 3 mm across
  function dot(pg, b, a, w, size, shift) {
    var sx = shift ? shift.x : 0, sy = shift ? shift.y : 0, r = U(0.9, 1.5) * (size || 1), cx = b.x + b.w / 2 + U(-0.7, 0.7) + sx, cy = b.y + b.h / 2 + U(-0.5, 0.5) + sy, pts = [];
    for (var t = 0; t < 14; t++) { var rr = r * (1 - t / 16); pts.push({ x: cx + rr * Math.cos(t * 1.4), y: cy + rr * Math.sin(t * 1.4) }); }
    stroke(pg, pts, Math.max(0.6, w || 0.6), a);
  }
  // a pen slip: a line from the box next door that clips a corner of this box (Dean's sheet 104, Q9 into Q10)
  function stray(pg, b, a, w) {
    var fromTop = rnd() < 0.5, x = b.x + b.w * U(0.05, 0.5);
    if (fromTop) stroke(pg, [{ x: x - U(1, 3), y: b.y - U(2, 4) }, { x: x + U(0.5, 2.5), y: b.y + b.h * U(0.25, 0.5) }], w || 0.5, a);
    else stroke(pg, [{ x: b.x - U(2, 4), y: b.y + b.h * U(0.5, 0.9) }, { x: b.x + b.w * U(0.15, 0.35), y: b.y + b.h + U(1, 3) }], w || 0.5, a);
  }
  function smudge(pg, b, a) {
    var cx = (b.x + b.w * U(0.2, 0.8)) * PPM, cy = (b.y + b.h * U(0.2, 0.8)) * PPM, rx = b.w * U(0.3, 0.6) * PPM, ry = b.h * U(0.4, 0.8) * PPM;
    for (var y = Math.floor(cy - 2 * ry); y < cy + 2 * ry; y++) for (var x = Math.floor(cx - 2 * rx); x < cx + 2 * rx; x++) {
      if (x < 0 || y < 0 || x >= pg.w || y >= pg.h) continue;
      var e = ((x - cx) * (x - cx)) / (rx * rx) + ((y - cy) * (y - cy)) / (ry * ry), k = y * pg.w + x;
      pg.v[k] *= 1 - a * Math.exp(-e);
    }
  }
  /* Pens: [darkness from, to, line mm from, to] in the reader's ink channel (min of R, G, B: a yellow highlighter is darker there
     than it looks, a silver marker is a mid grey that shines). null line = the pen's colouring hatch picks its own. */
  var PENS = { ballpoint: [0.72, 0.9, 0.45, 0.8], felt: [0.85, 0.97, 0.7, 1.1], pencil: [0.42, 0.6, 0.45, 0.65], faint: [0.2, 0.34, 0.4, 0.6],
    thin_biro: [0.6, 0.8, 0.28, 0.4], fat_felt: [0.88, 0.97, 1.4, 2.0], light_touch: [0.22, 0.38, 0.3, 0.45],
    highlighter: [0.35, 0.62, 3.6, 4.8], sharpie: [0.25, 0.45, 0.9, 1.3] };
  function pen(kind) { var p = PENS[kind]; return U(p[0], p[1]); }
  function penW(kind) { var p = PENS[kind]; return U(p[2], p[3]); }

  /* The team's OWN mark, the way the sheet asks (the sheet's mark: fill, tick, small), drawn in `style`:
     colour (a colour-in), swipe (a highlighter), tick, slash, scribble, dot, cross. o: {size 0..1 (a part mark), over, shift} */
  function own(pg, b, style, a, w, o) {
    o = o || {};
    var k = o.size || 1;
    if (style === 'colour') fill(pg, b, a, k >= 1 ? U(0.9, 1) : k, o.over != null ? o.over : U(0, 0.6), o.shift, w > 1.2 ? w : null);
    else if (style === 'swipe') swipe(pg, b, a, w, k, o.shift);
    else if (style === 'tick') tick(pg, b, a, w, k >= 1 ? 1 : 0.6, o.shift);
    else if (style === 'slash') slash(pg, b, a, w, k >= 1 ? 1 : 0.6, o.shift);
    else if (style === 'scribble') scribble(pg, b, a, w, k >= 1 ? 1 : 0.6, o.shift);
    else if (style === 'dot') dot(pg, b, a, w, k >= 1 ? 1 : 0.7, o.shift);
    else if (style === 'cross') cross(pg, b, a, w);
  }
  // How a team marks a sheet that asks for `mode`, with `penKind`: what a hand actually does
  function styleFor(mode, penKind) {
    if (penKind === 'highlighter') return 'swipe';
    if (mode === 'tick') return rnd() < 0.65 ? 'tick' : 'slash';
    if (mode === 'small') { var u = rnd(); return u < 0.6 ? 'scribble' : (u < 0.8 ? 'dot' : 'tick'); }
    return 'colour';
  }

  /* Put a team's marks on a page for one round. rows: [{kind, opt, opt2, style, pen}] for questions 1..10 (or 20).
     kinds: blank, fill (the sheet's own mark, in r.style), partial (a part mark), faint (a faint pencil one), tick, cross (on an
     empty box), xfill (a box marked, then crossed out, and opt2 marked: two boxes), two (opt and opt2 marked), smudge (opt marked,
     a light smudge over opt2), offset (opt marked half off its box), stray (opt marked, a slip of the pen clips opt2). */
  function mark(pg, layout, round, rows, penKind, mode, design) {
    var bx = S.boxes(layout, round, mode, design);
    rows.forEach(function (r, i) {
      var q = i + 1, row = bx.filter(function (b) { return b.q === q; });
      if (!row.length) return;
      var A = function (o) { return row[o]; };
      var pk = r.pen || penKind, a = pen(pk), w = penW(pk), st = r.style || 'colour';
      if (r.kind === 'fill') own(pg, A(r.opt), st, a, w);
      else if (r.kind === 'partial') own(pg, A(r.opt), st, a, w, { size: U(0.6, 0.85), over: U(0, 0.4) });
      else if (r.kind === 'faint') own(pg, A(r.opt), st, pen('faint'), penW('faint'), { over: U(0, 0.5) });
      else if (r.kind === 'tick') tick(pg, A(r.opt), a, Math.min(w, 1.2));
      else if (r.kind === 'cross') cross(pg, A(r.opt), a, Math.min(w, 1.2));
      else if (r.kind === 'xfill') { own(pg, A(r.opt), st, a, w); cross(pg, A(r.opt), Math.min(0.97, a + 0.05), Math.min(w, 1.2)); own(pg, A(r.opt2), st, a, w); }
      else if (r.kind === 'two') { own(pg, A(r.opt), st, a, w, { size: U(0.85, 1) >= 0.9 ? 1 : 0.85 }); own(pg, A(r.opt2), r.style2 || st, pen(r.pen2 || pk), w, { size: U(0.75, 1) >= 0.85 ? 1 : 0.8 }); }
      else if (r.kind === 'smudge') { own(pg, A(r.opt), st, a, w); smudge(pg, A(r.opt2), U(0.08, 0.16)); }
      else if (r.kind === 'offset') own(pg, A(r.opt), st, a, w, { over: U(0, 0.3), shift: { x: U(-2.5, 2.5) * A(r.opt).w / 10, y: U(-1.1, 1.1) } });
      else if (r.kind === 'stray') { own(pg, A(r.opt), st, a, w); stray(pg, A(r.opt2), a, Math.min(w, 0.8)); }
    });
  }

  /* --------------------------------------------------------------- the camera --------------------------------------------------------------- */
  function hom(src, dst) { return VPSheetRead.homography(src, dst); }
  function inv3(m) {
    var a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8];
    var A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
    return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  }
  /* o: {W, H (frame), cover (page height share of the frame), rot (degrees), tilt (0..1 perspective), bow (mm), table (ink level),
         light (paper level 0..255 at its brightest), shadow (0..1), vignette (0..0.5), noise (grey levels), blur (px)} */
  function camera(pg, o) {
    var W = o.W, Hh = o.H, PW = S.PAGE.w, PH = S.PAGE.h;
    // page corners in the frame: centred, scaled, turned, then each corner pushed for a tilt
    var sc = (Math.min(W, Hh) === W ? (W * o.cover) / PW : (Hh * o.cover) / PH);
    var landscape = W > Hh;
    if (landscape) sc = (Hh * o.cover) / PW;   // a sheet photographed side-on in a landscape frame
    var rot = (o.rot || 0) * Math.PI / 180, cx = W / 2 + U(-0.04, 0.04) * W, cy = Hh / 2 + U(-0.04, 0.04) * Hh;
    var pc = [{ x: 0, y: 0 }, { x: PW, y: 0 }, { x: PW, y: PH }, { x: 0, y: PH }];
    var dst = pc.map(function (p) {
      var x = (p.x - PW / 2) * sc, y = (p.y - PH / 2) * sc;
      var xr = x * Math.cos(rot) - y * Math.sin(rot), yr = x * Math.sin(rot) + y * Math.cos(rot);
      return { x: cx + xr, y: cy + yr };
    });
    // tilt: the far edge (a random side) shrinks towards the middle
    var t = o.tilt || 0, side = Math.floor(rnd() * 4);
    var a1 = side, a2 = (side + 1) % 4, mx = (dst[a1].x + dst[a2].x) / 2, my = (dst[a1].y + dst[a2].y) / 2;
    dst[a1] = { x: dst[a1].x + (mx - dst[a1].x) * t * 0.6, y: dst[a1].y + (cy - dst[a1].y) * t * 0.25 };
    dst[a2] = { x: dst[a2].x + (mx - dst[a2].x) * t * 0.6, y: dst[a2].y + (cy - dst[a2].y) * t * 0.25 };
    dst.forEach(function (p) { p.x += N() * W * 0.006; p.y += N() * Hh * 0.006; });
    // the phone only takes the photo with all four corners in the frame (vp-sheetread.js find): pull the page back in if needed
    var minx = Math.min.apply(null, dst.map(function (p) { return p.x; })), maxx = Math.max.apply(null, dst.map(function (p) { return p.x; }));
    var miny = Math.min.apply(null, dst.map(function (p) { return p.y; })), maxy = Math.max.apply(null, dst.map(function (p) { return p.y; }));
    var fx = Math.min(1, (W * 0.97) / (maxx - minx)), fy = Math.min(1, (Hh * 0.97) / (maxy - miny)), f = Math.min(fx, fy);
    var mcx = (minx + maxx) / 2, mcy = (miny + maxy) / 2;
    dst = dst.map(function (p) { return { x: W / 2 + (p.x - mcx) * f, y: Hh / 2 + (p.y - mcy) * f }; });
    var Hm = hom(pc, dst), Hi = inv3(Hm);
    var out = new Float32Array(W * Hh);
    var bow = o.bow || 0, bowDir = rnd() < 0.5;
    var light = o.light || 235, shadow = o.shadow || 0, vig = o.vignette || 0, table = o.table != null ? o.table : 0.3;
    var shx = U(0, W), shy = U(0, Hh), shr = U(0.2, 0.45) * Math.max(W, Hh);
    var gx = U(-0.25, 0.25), gy = U(-0.25, 0.25);
    for (var y = 0; y < Hh; y++) for (var x = 0; x < W; x++) {
      var d = Hi[6] * x + Hi[7] * y + Hi[8], px = (Hi[0] * x + Hi[1] * y + Hi[2]) / d, py = (Hi[3] * x + Hi[4] * y + Hi[5]) / d;
      if (bow) { var tt = bowDir ? px / PW : py / PH; var disp = bow * Math.sin(Math.PI * tt); if (bowDir) py += disp * (py / PH - 0.5) * 2 * 0.5; else px += disp * (px / PW - 0.5) * 2 * 0.5; }
      var v;
      if (px < 0 || py < 0 || px >= PW || py >= PH) v = table + 0.04 * Math.sin(x * 0.07 + y * 0.013) + 0.02 * N();
      else {
        var gx2 = px * PPM - 0.5, gy2 = py * PPM - 0.5, x0 = Math.max(0, Math.floor(gx2)), y0 = Math.max(0, Math.floor(gy2)), x1 = Math.min(pg.w - 1, x0 + 1), y1 = Math.min(pg.h - 1, y0 + 1), fx = gx2 - x0, fy = gy2 - y0;
        if (fx < 0) fx = 0; if (fy < 0) fy = 0;
        v = (pg.v[y0 * pg.w + x0] * (1 - fx) + pg.v[y0 * pg.w + x1] * fx) * (1 - fy) + (pg.v[y1 * pg.w + x0] * (1 - fx) + pg.v[y1 * pg.w + x1] * fx) * fy;
      }
      var ill = 1 + gx * (x / W - 0.5) + gy * (y / Hh - 0.5);
      var rx = (x - W / 2) / (W / 2), ry = (y - Hh / 2) / (Hh / 2); ill *= 1 - vig * (rx * rx + ry * ry) / 2;
      if (shadow) { var sd = Math.sqrt((x - shx) * (x - shx) + (y - shy) * (y - shy)) / shr; ill *= 1 - shadow * Math.max(0, Math.min(1, 1.6 - sd)); }
      out[y * W + x] = v * light * ill;
    }
    if (o.blur > 0.3) blur(out, W, Hh, o.blur);
    var g = new Uint8Array(W * Hh), nz = o.noise || 0;
    for (var k = 0; k < out.length; k++) { var q = out[k] + (nz ? N() * nz : 0); g[k] = q < 0 ? 0 : (q > 255 ? 255 : Math.round(q)); }
    return { w: W, h: Hh, gray: g, H: Hm };
  }
  function blur(a, W, H, s) {
    var r = Math.ceil(s * 2.5), k = [], sum = 0;
    for (var i = -r; i <= r; i++) { var e = Math.exp(-i * i / (2 * s * s)); k.push(e); sum += e; }
    k = k.map(function (e) { return e / sum; });
    var tmp = new Float32Array(a.length);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { var acc = 0; for (var j = -r; j <= r; j++) { var xx = x + j < 0 ? 0 : (x + j >= W ? W - 1 : x + j); acc += a[y * W + xx] * k[j + r]; } tmp[y * W + x] = acc; }
    for (var y2 = 0; y2 < H; y2++) for (var x2 = 0; x2 < W; x2++) { var acc2 = 0; for (var j2 = -r; j2 <= r; j2++) { var yy = y2 + j2 < 0 ? 0 : (y2 + j2 >= H ? H - 1 : y2 + j2); acc2 += tmp[yy * W + x2] * k[j2 + r]; } a[y2 * W + x2] = acc2; }
  }

  /* ------------------------------------------------------------- the conditions ------------------------------------------------------------- */
  /* A team's answers for one round on a sheet that asks for `mode`: mostly one box marked their way, some blanks, plus the
     condition's own kind of mark. "other_way" is a team marking the way the sheet did NOT ask: ticks and crosses on a colour-in
     sheet; colour-ins and crosses on a tick or small-box sheet. */
  function rowsFor(cond, n, mode, penKind) {
    var rows = [];
    mode = mode || 'fill';
    for (var i = 0; i < n; i++) {
      var opt = Math.floor(rnd() * 4), opt2 = (opt + 1 + Math.floor(rnd() * 3)) % 4, r = { kind: 'fill', opt: opt, opt2: opt2, style: styleFor(mode, penKind) };
      if (rnd() < 0.1) r.kind = 'blank';
      if (cond === 'faint' && r.kind !== 'blank') r.kind = 'faint';
      if (cond === 'partial' && r.kind !== 'blank') r.kind = 'partial';
      if (cond === 'two_marks' && rnd() < 0.4) r.kind = 'two';
      if (cond === 'crossed_out' && rnd() < 0.4) r.kind = 'xfill';
      if (cond === 'other_way' && rnd() < 0.45) {
        if (mode === 'fill') r.kind = rnd() < 0.6 ? 'tick' : 'cross';
        else r.style = rnd() < 0.5 ? 'colour' : 'cross';
      }
      if (cond === 'smudges' && rnd() < 0.4) r.kind = 'smudge';
      if (cond === 'outside_box' && rnd() < 0.5) r.kind = 'offset';
      if (cond === 'stray_lines' && rnd() < 0.35) r.kind = 'stray';
      if (cond === 'everything_hard') r.kind = pick(['fill', 'fill', 'faint', 'partial', 'two', 'xfill', 'tick', 'cross', 'smudge', 'offset', 'stray', 'blank']);
      rows.push(r);
    }
    return rows;
  }
  /* What the reader should say for a row: {want: 'one'|'blank'|'two'|'check', answer, alsoOk: [acceptable statuses]}.
     ANY clear mark in one box is that box on every sheet (INBOX 394, Dean 14 Nov: "fill the box or tick it", and "a cross counts as a
     mark"): a colour-in, a tick or a cross. It used to be for the host on a colour-in sheet; the sheet now says the opposite. */
  function truth(r, mode) {
    var any = true;
    switch (r.kind) {
      case 'blank': return { want: 'blank', answer: -1, alsoOk: [] };
      case 'fill': case 'partial': case 'faint': case 'offset': case 'stray':
        if (r.kind === 'fill' && r.style === 'cross' && !any) return { want: 'check', answer: -1, alsoOk: [] };
        return { want: 'one', answer: r.opt, alsoOk: ['check'] };
      case 'two': case 'xfill': return { want: 'two', answer: -1, alsoOk: ['check'] };
      case 'smudge': return { want: 'one', answer: r.opt, alsoOk: ['check'] };
      case 'tick': return any ? { want: 'one', answer: r.opt, alsoOk: ['check'] } : { want: 'check', answer: r.opt, alsoOk: ['one'] };   // "one" is fine only if it is the ticked box
      case 'cross': return any ? { want: 'one', answer: r.opt, alsoOk: ['check'] } : { want: 'check', answer: -1, alsoOk: [] };            // an X on an empty box: the host decides on a colour-in sheet
    }
    return { want: 'check', answer: -1, alsoOk: [] };
  }
  function cameraFor(cond) {
    var portrait = rnd() < 0.75, W = portrait ? pick([1080, 1200, 1500]) : pick([1920, 1600, 2000]), H = portrait ? Math.round(W * pick([16 / 9, 4 / 3])) : Math.round(W * pick([9 / 16, 3 / 4]));
    if (!portrait && W === 1920) H = 1080;
    var o = { W: W, H: H, cover: U(0.72, 0.92), rot: U(-6, 6), tilt: U(0, 0.12), bow: U(0, 1.2), table: pick([0.18, 0.3, 0.45, 0.85]),
      light: U(190, 245), shadow: rnd() < 0.3 ? U(0.1, 0.3) : 0, vignette: U(0, 0.25), noise: U(1.5, 4), blur: U(0.3, 1.0) };
    if (!portrait) o.rot += 90 * (rnd() < 0.5 ? 1 : -1);
    if (rnd() < 0.25) o.rot += 180;   // a sheet the right way up for the team is upside down for a host across the table
    if (cond === 'skewed') { o.rot = U(-25, 25) + (rnd() < 0.3 ? 180 : 0); o.tilt = U(0.2, 0.42); o.bow = U(1, 3.5); o.cover = U(0.62, 0.86); }
    if (cond === 'low_light') { o.light = U(45, 95); o.noise = U(5, 10); o.shadow = rnd() < 0.5 ? U(0.2, 0.45) : 0; o.blur = U(0.6, 1.4); }
    if (cond === 'blurry') o.blur = U(1.4, 2.6);
    if (cond === 'far_away') o.cover = U(0.55, 0.66);
    if (cond === 'upside_down') o.rot = 180 + U(-12, 12);
    if (cond === 'everything_hard') { o.rot = U(-20, 20) + (rnd() < 0.4 ? 180 : 0); o.tilt = U(0.1, 0.35); o.bow = U(0.5, 3); o.light = U(60, 200); o.noise = U(3, 8); o.blur = U(0.5, 1.8); o.shadow = rnd() < 0.5 ? U(0.1, 0.4) : 0; o.cover = U(0.6, 0.88); }
    return o;
  }
  /* The 14 photo conditions of 13 Nov, then (INBOX 379, Dean 14 Nov: he had no pencil, tried a highlighter and a silver marker)
     one condition per pen, and slips of the pen. "other_way" was "ticks_crosses" on 13 Nov (same seeds). */
  var CONDITIONS = ['clean', 'faint', 'partial', 'two_marks', 'crossed_out', 'other_way', 'smudges', 'outside_box', 'skewed', 'upside_down', 'low_light', 'blurry', 'far_away', 'everything_hard',
    'highlighter', 'sharpie', 'fat_felt', 'thin_biro', 'pencil', 'light_touch', 'stray_lines', 'cut_corner'];   // cut_corner: INBOX 394, one corner square missing
  var PENFOR = { clean: ['ballpoint', 'felt'], faint: ['pencil'], low_light: ['ballpoint', 'felt', 'pencil'], everything_hard: ['ballpoint', 'felt', 'pencil', 'thin_biro', 'fat_felt', 'highlighter', 'sharpie'],
    highlighter: ['highlighter'], sharpie: ['sharpie'], fat_felt: ['fat_felt'], thin_biro: ['thin_biro'], pencil: ['pencil'], light_touch: ['light_touch'] };

  /* One test case: a whole sheet, one round of marks, one photo. */
  function makeCase(cond, i, o) {
    o = o || {};
    var design = o.design || 2, mk = S.markOf(o.mark);
    setSeed(1000 * (CONDITIONS.indexOf(cond) + 1) + i);
    var layout = pick(['A', 'A', 'A', 'B', 'C']), rounds = S.roundsOn(layout), round = pick(rounds), per = S.perRound(layout);
    var no = 1 + Math.floor(rnd() * 400);
    var letter = design === 1 ? layout : S.letterFor(layout, design, mk);
    var code = 'HTTPS://VENUEPLAY.COM.AU/C/T' + 'S7SF' + ('00' + no).slice(-3) + letter + 'XQPNMPG' + 'ABCDEFGHJK'.charAt(i % 10);
    var pg = page(layout, code, { toner: U(0.04, 0.16), design: design, mark: mk, hideFid: cond === 'cut_corner' ? i % 4 : -1 });
    var penKind = pick(PENFOR[cond] || ['ballpoint', 'ballpoint', 'felt', 'pencil']);
    // earlier rounds on the sheet are filled too (the camera sees a used sheet), only `round` is read
    rounds.forEach(function (r) { if (r < round) mark(pg, layout, r, rowsFor('clean', per, mk, penKind), penKind, mk, design); });
    var rows = rowsFor(cond, per, mk, penKind);
    mark(pg, layout, round, rows, penKind, mk, design);
    var cam = camera(pg, cameraFor(cond));
    return { H: cam.H, cond: cond, i: i, layout: layout, round: round, code: code, rows: rows, truth: rows.map(function (r) { return truth(r, mk); }), img: { w: cam.w, h: cam.h, gray: cam.gray }, pen: penKind, mark: mk };
  }

  return { page: page, mark: mark, camera: camera, makeCase: makeCase, truth: truth, CONDITIONS: CONDITIONS, setSeed: setSeed, rnd: rnd, PPM: PPM };
})();

/* A grey PNG writer (stored deflate blocks, no compression library), for looking at a test photo. */
function pngGray(w, h, g) {
  var raw = new Uint8Array((w + 1) * h);
  for (var y = 0; y < h; y++) { raw[y * (w + 1)] = 0; raw.set(g.subarray(y * w, (y + 1) * w), y * (w + 1) + 1); }
  var crcT = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  function crc(b, s, e) { var c = 0xFFFFFFFF; for (var i = s; i < e; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  var blocks = Math.ceil(raw.length / 65535), zlen = 2 + raw.length + blocks * 5 + 4, z = new Uint8Array(zlen), p = 0;
  z[p++] = 0x78; z[p++] = 0x01;
  for (var b = 0; b < blocks; b++) {
    var s = b * 65535, l = Math.min(65535, raw.length - s);
    z[p++] = b === blocks - 1 ? 1 : 0; z[p++] = l & 255; z[p++] = l >>> 8; z[p++] = ~l & 255; z[p++] = (~l >>> 8) & 255;
    z.set(raw.subarray(s, s + l), p); p += l;
  }
  var a1 = 1, a2 = 0; for (var i = 0; i < raw.length; i++) { a1 = (a1 + raw[i]) % 65521; a2 = (a2 + a1) % 65521; }
  z[p++] = a2 >>> 8; z[p++] = a2 & 255; z[p++] = a1 >>> 8; z[p++] = a1 & 255;
  var chunks = [];
  function chunk(type, data) {
    var c = new Uint8Array(12 + data.length);
    c[0] = data.length >>> 24; c[1] = (data.length >>> 16) & 255; c[2] = (data.length >>> 8) & 255; c[3] = data.length & 255;
    for (var i = 0; i < 4; i++) c[4 + i] = type.charCodeAt(i);
    c.set(data, 8);
    var v = crc(c, 4, 8 + data.length); c[8 + data.length] = v >>> 24; c[9 + data.length] = (v >>> 16) & 255; c[10 + data.length] = (v >>> 8) & 255; c[11 + data.length] = v & 255;
    chunks.push(c);
  }
  var ih = new Uint8Array(13); ih[0] = w >>> 24; ih[1] = (w >>> 16) & 255; ih[2] = (w >>> 8) & 255; ih[3] = w & 255; ih[4] = h >>> 24; ih[5] = (h >>> 16) & 255; ih[6] = (h >>> 8) & 255; ih[7] = h & 255; ih[8] = 8; ih[9] = 0;
  chunk('IHDR', ih); chunk('IDAT', z); chunk('IEND', new Uint8Array(0));
  var total = 8 + chunks.reduce(function (s, c) { return s + c.length; }, 0), out = new Uint8Array(total);
  out.set([137, 80, 78, 71, 13, 10, 26, 10], 0); var q = 8; chunks.forEach(function (c) { out.set(c, q); q += c.length; });
  return out;
}
