/* vp-sheetread.js -- READING A PHOTO OF A PAPER TRIVIA ANSWER SHEET, ON THE HOST'S PHONE (INBOX 276 F, 371; 13 Nov 2026).

   Dean's rule: no typed scores. The host photographs each team's sheet after the round; this reads which boxes are coloured.
   The host CONFIRMS what it read before anything reaches the board (venueplay/app/trivia/mark.html), and anything it is not sure
   of is shown to the host as a crop of the photo, never guessed silently.

   How it reads (pure JavaScript, no outside service, runs on the phone and under jsc for the tests):
     1. The ink channel: min(R, G, B), so a blue, red or green pen reads as dark as pencil, and the light's colour cancels out.
     2. The four corner squares: dark, solid, square blobs with paper all round them. Every set of four is tried in every turn
        (a sheet photographed upside down from across the table is normal) and checked against the page: the black header must
        be dark and the margins light. The best fit gives the page-to-photo mapping (a homography: angle and tilt both fine).
     3. Each round block is lined up again on its own printed box outlines (paper is never flat), then each row.
     4. Each box: how dark its darkest ink is (L, against this row's own paper and the printed black) and how much of the box
        is covered by ink at least half that dark (cover). Colour-in = high cover at any darkness (a faint pencil fill is still a
        fill). A tick or a cross = dark but thin. Nothing = no ink. In between = not sure.
     5. Each question: one box coloured = that answer. None = no answer. Two or more = "two boxes coloured" (the printed rule:
        no point; the host can call a smudge). A tick, a cross, or anything it is unsure of = CHECK: the host decides.

   Geometry comes from vp-papersheet.js (the same numbers the sheet is printed from). jsQR (vendored, /app/vendor) reads the code.

   API:  VPSheetRead.read(img, {round, layout?, jsQR?}) -> {ok, reason, say, code, layout, rows:[...], quality}
         img = {w, h, data: RGBA bytes} or {w, h, gray: one byte a pixel (already the ink channel)}
         VPSheetRead.find(img) -> the corners only (cheap, for the live camera: "the camera finds the corners itself") */
(function (root) {
  "use strict";
  var S = root.VPPaperSheet;   // read again at every call: the page may load vp-papersheet.js after this file
  function ready() { S = root.VPPaperSheet; if (!S) throw new Error("vp-papersheet.js is not loaded"); }

  /* ---------------------------------------------------------------- images ---------------------------------------------------------------- */
  // The ink channel at most `maxSide` pixels on the long side (area average), as a Float32Array 0..255.
  function toGray(img, maxSide) {
    var w = img.w, h = img.h, k = Math.min(1, maxSide / Math.max(w, h));
    var W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
    var out = new Float32Array(W * H), cnt = new Float32Array(W * H);
    var src = img.gray, rgba = img.data, sx = W / w, sy = H / h;
    for (var y = 0; y < h; y++) {
      var oy = Math.min(H - 1, Math.floor(y * sy)) * W;
      for (var x = 0; x < w; x++) {
        var v;
        if (src) v = src[y * w + x];
        else { var i = (y * w + x) * 4, r = rgba[i], g = rgba[i + 1], b = rgba[i + 2]; v = r < g ? (r < b ? r : b) : (g < b ? g : b); }
        var o = oy + Math.min(W - 1, Math.floor(x * sx));
        out[o] += v; cnt[o]++;
      }
    }
    for (var j = 0; j < out.length; j++) out[j] = cnt[j] ? out[j] / cnt[j] : 255;
    return { w: W, h: H, g: out, k: k };
  }
  function sample(im, x, y) {
    if (!(x >= 0 && y >= 0 && x <= im.w - 1 && y <= im.h - 1)) return -1;
    var x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(im.w - 1, x0 + 1), y1 = Math.min(im.h - 1, y0 + 1), fx = x - x0, fy = y - y0, g = im.g, w = im.w;
    return (g[y0 * w + x0] * (1 - fx) + g[y0 * w + x1] * fx) * (1 - fy) + (g[y1 * w + x0] * (1 - fx) + g[y1 * w + x1] * fx) * fy;
  }

  /* --------------------------------------------------------------- homography --------------------------------------------------------------- */
  // H maps page mm (x, y) to image pixels. src/dst: 4 points each.
  function homography(src, dst) {
    var A = [], b = [];
    for (var i = 0; i < 4; i++) {
      var x = src[i].x, y = src[i].y, u = dst[i].x, v = dst[i].y;
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    var n = 8;
    for (var c = 0; c < n; c++) {
      var p = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      var t = A[c]; A[c] = A[p]; A[p] = t; var tb = b[c]; b[c] = b[p]; b[p] = tb;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === c) continue;
        var f = A[r2][c] / A[c][c];
        if (!f) continue;
        for (var k = c; k < n; k++) A[r2][k] -= f * A[c][k];
        b[r2] -= f * b[c];
      }
    }
    var h = [];
    for (var q = 0; q < n; q++) h.push(b[q] / A[q][q]);
    h.push(1);
    return h;
  }
  function apply(H, x, y) { var d = H[6] * x + H[7] * y + H[8]; return { x: (H[0] * x + H[1] * y + H[2]) / d, y: (H[3] * x + H[4] * y + H[5]) / d }; }
  function scaleH(H, k) { return [H[0] * k, H[1] * k, H[2] * k, H[3] * k, H[4] * k, H[5] * k, H[6], H[7], H[8]]; }
  function samplePage(im, H, x, y) { var p = apply(H, x, y); return sample(im, p.x, p.y); }

  /* ---------------------------------------------------------- the corner squares ---------------------------------------------------------- */
  function blobs(im) {
    var w = im.w, h = im.h, g = im.g, n = w * h;
    // local mean by an integral image, a window about 1/14 of the long side
    var I = new Float64Array((w + 1) * (h + 1));
    for (var y = 0; y < h; y++) { var row = 0; for (var x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    var R = Math.max(4, Math.round(Math.max(w, h) / 28));
    var dark = new Uint8Array(n);
    for (var y2 = 0; y2 < h; y2++) {
      var ya = Math.max(0, y2 - R), yb = Math.min(h, y2 + R + 1);
      for (var x2 = 0; x2 < w; x2++) {
        var xa = Math.max(0, x2 - R), xb = Math.min(w, x2 + R + 1);
        var m = (I[yb * (w + 1) + xb] - I[ya * (w + 1) + xb] - I[yb * (w + 1) + xa] + I[ya * (w + 1) + xa]) / ((yb - ya) * (xb - xa));
        var v = g[y2 * w + x2];
        if (v < m * 0.72 && m - v > 12) dark[y2 * w + x2] = 1;
      }
    }
    // connected components, two passes with union-find
    var lab = new Int32Array(n), par = [0];
    function find(a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }
    for (var y3 = 0; y3 < h; y3++) for (var x3 = 0; x3 < w; x3++) {
      var i = y3 * w + x3;
      if (!dark[i]) continue;
      var l = x3 > 0 ? lab[i - 1] : 0, u = y3 > 0 ? lab[i - w] : 0;
      if (!l && !u) { par.push(par.length); lab[i] = par.length - 1; }
      else if (l && u) { var a = find(l), c = find(u); lab[i] = Math.min(a, c); if (a !== c) par[Math.max(a, c)] = Math.min(a, c); }
      else lab[i] = l || u;
    }
    var st = {};
    for (var y4 = 0; y4 < h; y4++) for (var x4 = 0; x4 < w; x4++) {
      var j = y4 * w + x4;
      if (!lab[j]) continue;
      var r = find(lab[j]), s = st[r];
      if (!s) s = st[r] = { n: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0, x0: x4, x1: x4, y0: y4, y1: y4, sv: 0 };
      s.n++; s.sx += x4; s.sy += y4; s.sxx += x4 * x4; s.syy += y4 * y4; s.sxy += x4 * y4; s.sv += g[j];
      if (x4 < s.x0) s.x0 = x4; if (x4 > s.x1) s.x1 = x4; if (y4 < s.y0) s.y0 = y4; if (y4 > s.y1) s.y1 = y4;
    }
    var out = [], minA = Math.max(16, (w * h) / 40000), maxA = (w * h) / 60;
    Object.keys(st).forEach(function (k) {
      var s = st[k];
      if (s.n < minA || s.n > maxA) return;
      var cx = s.sx / s.n, cy = s.sy / s.n;
      var vx = s.sxx / s.n - cx * cx, vy = s.syy / s.n - cy * cy, cxy = s.sxy / s.n - cx * cy;
      var tr = vx + vy, det = vx * vy - cxy * cxy;
      if (det <= 0) return;
      var disc = Math.sqrt(Math.max(0, tr * tr / 4 - det)), l1 = tr / 2 + disc, l2 = tr / 2 - disc;
      var elong = Math.sqrt(l1 / Math.max(1e-9, l2));
      var solid = s.n / (12 * Math.sqrt(det));
      if (elong > 1.6 || solid < 0.78 || solid > 1.2) return;
      // paper all round: a ring at 0.95 of the blob's side
      var side = Math.sqrt(s.n), rr = side * 0.95, ring = 0, rn = 0;
      for (var t = 0; t < 16; t++) { var vv = sample(im, cx + rr * Math.cos(t * Math.PI / 8), cy + rr * Math.sin(t * Math.PI / 8)); if (vv >= 0) { ring += vv; rn++; } }
      if (rn < 10) return;
      ring /= rn;
      var inside = s.sv / s.n;
      if (ring - inside < 25) return;
      out.push({ x: cx, y: cy, side: side, score: (ring - inside) / Math.max(1, ring) - Math.abs(1 - solid) - (elong - 1) * 0.5, ink: inside, paper: ring });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  // Order 4 points round a convex quadrilateral (clockwise in image space, y down) starting top-left-most.
  function orderQuad(p) {
    var cx = 0, cy = 0; p.forEach(function (q) { cx += q.x; cy += q.y; }); cx /= 4; cy /= 4;
    var s = p.slice().sort(function (a, b) { return Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx); });
    // convex check
    for (var i = 0; i < 4; i++) {
      var a = s[i], b = s[(i + 1) % 4], c = s[(i + 2) % 4];
      if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0) return null;
    }
    return s;
  }
  /* A quadrilateral that could be an A4 page in a photo: big enough (a quarter of the frame or more), opposite sides alike, and
     long sides about 1.41 times the short ones (generous: a tilted photo bends both). */
  function quadSane(q, im) {
    function len(a, b) { return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)); }
    var s0 = len(q[0], q[1]), s1 = len(q[1], q[2]), s2 = len(q[2], q[3]), s3 = len(q[3], q[0]);
    if (Math.max(s0, s2) > 1.9 * Math.min(s0, s2) || Math.max(s1, s3) > 1.9 * Math.min(s1, s3)) return false;
    var r = (s0 + s2) / (s1 + s3); if (r < 1) r = 1 / r;
    if (r < 1.414 / 1.6 || r > 1.414 * 1.6) return false;
    var area = Math.abs((q[0].x * q[1].y - q[1].x * q[0].y) + (q[1].x * q[2].y - q[2].x * q[1].y) + (q[2].x * q[3].y - q[3].x * q[2].y) + (q[3].x * q[0].y - q[0].x * q[3].y)) / 2;
    return area >= 0.18 * im.w * im.h;
  }
  var api_last = {};   // debugging: the parts of the last fit()
  var CHECK_DARK = null, CHECK_LIGHT = null, CHECK_GAPS = null;
  function checks() {
    if (CHECK_DARK) return;
    CHECK_DARK = []; CHECK_LIGHT = [];
    /* dark: the middle of the top two round headers (their coloured or black bands, 12 mm tall, three rows of points well inside
       them, so a mapping a couple of millimetres out still lands in them). Dark on every design, and on a photo turned the wrong
       way up it lands among the rows of boxes, which are mostly paper. */
    var O = S.ORIENT, B0 = S.BLOCK;
    [B0.xs[0], B0.xs[1]].forEach(function (bx) {
      for (var i = 0; i <= 10; i++) {
        var x = bx + 4 + (B0.w - 8) * i / 10;
        CHECK_DARK.push({ x: x, y: B0.ys[0] + 3.2 }, { x: x, y: B0.ys[0] + 6 }, { x: x, y: B0.ys[0] + 8.8 });
      }
    });
    for (var j = 0; j <= 20; j++) {
      var x2 = 30 + 150 * j / 20;
      CHECK_LIGHT.push({ x: x2, y: S.FIDS[0].y + S.FID / 2 }, { x: x2, y: S.FIDS[2].y + S.FID / 2 }, { x: x2, y: S.HEAD.y + S.HEAD.h + 1.7 });
    }
    CHECK_GAPS = [];
    // the white gaps between the four round blocks, a cross down the middle of the page: they put the bottom corners on trial too
    var B = S.BLOCK, gx = (B.xs[0] + B.w + B.xs[1]) / 2, gy = (B.ys[0] + B.h + B.ys[1]) / 2;
    for (var k = 0; k <= 16; k++) {
      CHECK_GAPS.push({ x: gx, y: B.ys[0] + 4 + (B.ys[1] + B.h - B.ys[0] - 8) * k / 16 });
      CHECK_GAPS.push({ x: B.xs[0] + 4 + (B.xs[1] + B.w - B.xs[0] - 8) * k / 16, y: gy });
    }
  }
  /* How well a mapping fits the page: light where the page is white, dark where the header is black. -1..1, higher is better.
     loose = a corner may be cut off the photo, under a hand or in a shadow (INBOX 394): what is off the photo is left out, and one
     corner that does not look like a square costs a little instead of failing the whole mapping. */
  function fit(im, H, loose, skip) {
    checks();
    var d = 0, l = 0, i, v, dk = [], lt = [];
    for (i = 0; i < CHECK_DARK.length; i++) { v = samplePage(im, H, CHECK_DARK[i].x, CHECK_DARK[i].y); if (v < 0) { if (!loose) return -1; continue; } dk.push(v); }
    for (i = 0; i < CHECK_LIGHT.length; i++) { v = samplePage(im, H, CHECK_LIGHT[i].x, CHECK_LIGHT[i].y); if (v < 0) { if (!loose) return -1; continue; } lt.push(v); }
    if (dk.length < CHECK_DARK.length * 0.6 || lt.length < CHECK_LIGHT.length * 0.5) return -1;
    for (i = 0; i < dk.length; i++) d += dk[i];
    d /= dk.length;
    // the paper: its brighter share, so a shadow or a thumb across part of the margin does not drag it down
    l = pct(lt, loose ? 0.65 : 0.5);
    if (!loose) { l = 0; for (i = 0; i < lt.length; i++) l += lt[i]; l /= lt.length; }   // strict keeps the margin mean it was tuned with
    /* each corner square must be a whole 7 mm square where the mapping puts it: dark right out to 2.6 mm from its centre, and
       paper just outside. A smaller blob (a printed digit, a QR eye, a coloured box seen end on) fails this, whatever else fits. */
    var fc = S.fidCentres(), worst = 1, bad = 0;
    for (i = 0; i < 4; i++) {
      if (skip === i) continue;
      var inner = [], ring = [], offp = false;
      for (var ax = -1; ax <= 1; ax++) for (var ay = -1; ay <= 1; ay++) {
        v = samplePage(im, H, fc[i].x + ax * 2.6, fc[i].y + ay * 2.6); if (v < 0) { offp = true; continue; } inner.push(v);
        if (ax || ay) { v = samplePage(im, H, fc[i].x + ax * 5.6, fc[i].y + ay * 5.6); if (v >= 0) ring.push(v); }
      }
      if (offp || ring.length < 3) { if (!loose) return -1; bad++; continue; }
      /* a corner square sits 4 mm from the page's edge, so a ring point 5.6 mm out can be off the sheet, on the table: the
         brightest five of the eight are the paper (a hand or a shadow takes the rest); the seventh darkest inner sample of nine
         stands for the square (one sample a pixel off a soft or small one does not fail it) */
      inner.sort(function (p1, p2) { return p1 - p2; });
      ring.sort(function (p1, p2) { return p2 - p1; });
      var lout = 0, ln = Math.min(5, ring.length);
      for (var rq = 0; rq < ln; rq++) lout += ring[rq];
      lout /= ln;
      var w = (lout - inner[6]) / Math.max(1, lout);
      if (w < 0.25) { if (!loose) { api_last.worst = w; return -1 + w; } bad++; continue; }
      worst = Math.min(worst, w);
    }
    if (bad > 1) return -1;
    api_last.d = d; api_last.l = l; api_last.worst = worst;
    // the gaps: every sample should be paper; one that lands on a box or a frame costs, so a corner on the wrong blob loses
    var g = [];
    for (i = 0; i < CHECK_GAPS.length; i++) { v = samplePage(im, H, CHECK_GAPS[i].x, CHECK_GAPS[i].y); if (v < 0) { if (!loose) return -1; continue; } g.push(v); }
    if (g.length < CHECK_GAPS.length * 0.5) return -1;
    g.sort(function (a, b) { return a - b; });
    var gl = g[Math.floor(g.length * 0.15)];   // the darkest sixth of the gap samples
    api_last.gl = gl;
    return (l - d) / Math.max(1, l) - Math.max(0, (l - gl) / Math.max(1, l) - 0.12) - bad * 0.08;
  }

  /* A least squares homography (page mm -> pixels) through any number of point pairs, each with a weight. */
  function homographyLS(src, dst, wt) {
    var AtA = [], Atb = [], i, j, k, r;
    for (i = 0; i < 8; i++) { AtA.push([0, 0, 0, 0, 0, 0, 0, 0]); Atb.push(0); }
    for (i = 0; i < src.length; i++) {
      var x = src[i].x, y = src[i].y, u = dst[i].x, v = dst[i].y, w = wt ? wt[i] : 1;
      var rows = [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]], bs = [u, v];
      for (r = 0; r < 2; r++) for (j = 0; j < 8; j++) { Atb[j] += w * rows[r][j] * bs[r]; for (k = 0; k < 8; k++) AtA[j][k] += w * rows[r][j] * rows[r][k]; }
    }
    for (var c = 0; c < 8; c++) {
      var p = c;
      for (r = c + 1; r < 8; r++) if (Math.abs(AtA[r][c]) > Math.abs(AtA[p][c])) p = r;
      if (Math.abs(AtA[p][c]) < 1e-12) return null;
      var t = AtA[c]; AtA[c] = AtA[p]; AtA[p] = t; var tb = Atb[c]; Atb[c] = Atb[p]; Atb[p] = tb;
      for (var r2 = 0; r2 < 8; r2++) {
        if (r2 === c) continue;
        var f = AtA[r2][c] / AtA[c][c];
        if (!f) continue;
        for (k = c; k < 8; k++) AtA[r2][k] -= f * AtA[c][k];
        Atb[r2] -= f * Atb[c];
      }
    }
    var h = [];
    for (var q = 0; q < 8; q++) h.push(Atb[q] / AtA[q][q]);
    h.push(1);
    return h;
  }
  function dist(a, b) { return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)); }

  /* The page from the code's own position (INBOX 394): the QR is found anywhere in the photo, so it says exactly where the page's
     top-right is, the way up, and how big. The corner squares are then looked for near where the page says they must be, and the
     mapping is fitted through the QR's four corners AND every square found, so a square that is cut, blurred or under a hand just
     drops out. Needs three squares (the QR is only a small part of the page and cannot carry the far corners alone). */
  function qrGuided(im, qrPts, cands) {
    var q = S.HEAD.qr, box = [{ x: q.x, y: q.y }, { x: q.x + q.s, y: q.y }, { x: q.x + q.s, y: q.y + q.s }, { x: q.x, y: q.y + q.s }];
    var H = homography(box, qrPts);
    if (!H) return null;
    var fc = S.fidCentres(), found = null;
    for (var it = 0; it < 4; it++) {
      var src = box.slice(), dst = qrPts.slice(), wt = [1, 1, 1, 1], matched = [], n = 0;
      for (var i = 0; i < 4; i++) {
        var p = apply(H, fc[i].x, fc[i].y), pm = apply(H, fc[i].x + 10, fc[i].y), pm2 = apply(H, fc[i].x, fc[i].y + 10);
        var pxmm = (dist(p, pm) + dist(p, pm2)) / 20;
        if (!(pxmm > 0) || !isFinite(pxmm)) return null;
        var rad = (it === 0 ? 40 : it === 1 ? 18 : 8) * pxmm, best = null, bd = 1e9;
        for (var b = 0; b < cands.length; b++) {
          var c = cands[b], dd = dist(c, p);
          if (dd < rad && dd < bd && c.side > 3.2 * pxmm && c.side < 11 * pxmm) { bd = dd; best = c; }
        }
        matched.push(best);
        if (best) { src.push(fc[i]); dst.push({ x: best.x, y: best.y }); wt.push(3); n++; }
      }
      api_last.qg = (api_last.qg || []).concat([{ it: it, n: n, m: matched.map(function (z) { return z ? 1 : 0; }).join('') }]);
      if (n < 2) return null;
      var H2 = homographyLS(src, dst, wt);
      if (!H2) return null;
      H = H2; found = { H: H, n: n, matched: matched, anchors: src.map(function (pp, ix) { return { page: pp, img: dst[ix], w: wt[ix] }; }) };
    }
    return found;
  }

  /* The fourth corner square, looked for where the page's shape says it should be: the darkest compact patch there (a square a
     little soft, in a shadow or glare, that the blob finder passed over). Returns {x, y, side} or null. */
  function findNear(im, p, r, side) {
    if (!im.ii) {
      var w = im.w, h = im.h, I = new Float64Array((w + 1) * (h + 1)), g = im.g;
      for (var y = 0; y < h; y++) { var row = 0; for (var x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
      im.ii = I;
    }
    var I2 = im.ii, W1 = im.w + 1, sd = Math.max(3, Math.round(side)), half = Math.round(sd / 2), best = null;
    function mean(x0, y0, x1, y1) {
      x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(im.w, x1); y1 = Math.min(im.h, y1);
      if (x1 <= x0 || y1 <= y0) return -1;
      return (I2[y1 * W1 + x1] - I2[y0 * W1 + x1] - I2[y1 * W1 + x0] + I2[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0));
    }
    var ring = Math.round(sd * 0.9);
    for (var cy = Math.round(p.y - r); cy <= p.y + r; cy += 1) for (var cx = Math.round(p.x - r); cx <= p.x + r; cx += 1) {
      if (cx < half || cy < half || cx > im.w - half || cy > im.h - half) continue;
      var ins = mean(cx - half, cy - half, cx - half + sd, cy - half + sd);
      var outer = mean(cx - half - ring, cy - half - ring, cx - half + sd + ring, cy - half + sd + ring);
      var inner = (outer * (sd + 2 * ring) * (sd + 2 * ring) - ins * sd * sd) / ((sd + 2 * ring) * (sd + 2 * ring) - sd * sd);   // the ring alone
      var sc = inner - ins;
      if (sc > 22 && ins < 0.62 * inner && (!best || sc > best.sc)) best = { x: cx, y: cy, sc: sc };
    }
    return best ? { x: best.x, y: best.y, side: sd } : null;
  }

  /* Every way the page could lie in this picture, best first: [{H, fit, corners, how}]. The best-looking dark squares AND the
     outermost ones each way (a sheet of small coloured squares is full of dark squares nearly the size of a corner square, but the
     corner squares are always the furthest out of all of them). Four squares make a mapping. So do THREE: the fourth is where the
     page's own shape says it is (a corner cut off the photo, under a hand, or too soft to see). Or the code's own position (qrPts). */
  function hypotheses(im, qrPts) {
    var all = blobs(im), c = all.slice(0, 12);
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (d) {
      all.slice().sort(function (a, b) { return (b.x * d[0] + b.y * d[1]) - (a.x * d[0] + a.y * d[1]); }).slice(0, 2).forEach(function (q) { if (c.indexOf(q) < 0) c.push(q); });
    });
    var fids = S.fidCentres(), out = [], a, b, d, e, rot;
    if (qrPts) {
      var g = qrGuided(im, qrPts, all);
      if (g) { var fq = fit(im, g.H, true); out.push({ H: g.H, fit: fq, corners: fids.map(function (f) { return apply(g.H, f.x, f.y); }), how: "code+" + g.n, anchors: g.anchors }); }
    }
    for (a = 0; a < c.length; a++) for (b = a + 1; b < c.length; b++) for (d = b + 1; d < c.length; d++) for (e = d + 1; e < c.length; e++) {
      var four = [c[a], c[b], c[d], c[e]];
      var sides = four.map(function (q) { return q.side; });
      if (Math.max.apply(null, sides) > 2.6 * Math.min.apply(null, sides)) continue;
      var qd = orderQuad(four);
      if (!qd || !quadSane(qd, im)) continue;
      for (rot = 0; rot < 4; rot++) {
        var dst = [qd[rot % 4], qd[(rot + 1) % 4], qd[(rot + 2) % 4], qd[(rot + 3) % 4]];
        var H = homography(fids, dst);
        if (!H) continue;
        var f = fit(im, H, false);
        if (f > -0.45) out.push({ H: H, fit: f, corners: dst, how: "4", anchors: fids.map(function (fp, ix) { return { page: fp, img: dst[ix], w: 3 }; }) });
      }
    }
    // three squares and the page's own shape for the fourth
    var pc = function (i1, i2, i3) { return (fids[i2].x - fids[i1].x) * (fids[i3].y - fids[i2].y) - (fids[i2].y - fids[i1].y) * (fids[i3].x - fids[i2].x); };
    for (var m = 0; m < 4; m++) {
      var i1 = (m + 1) % 4, i2 = (m + 2) % 4, i3 = (m + 3) % 4;       // the three corners that are there, in order round the page
      var L12 = dist(fids[i1], fids[i2]), L23 = dist(fids[i2], fids[i3]), want = L12 / L23, sgn = pc(i1, i2, i3) > 0;
      for (var x1 = 0; x1 < c.length; x1++) for (var x2 = 0; x2 < c.length; x2++) {
        if (x2 === x1) continue;
        var A = c[x1], B = c[x2], l1 = dist(A, B);
        for (var x3 = 0; x3 < c.length; x3++) {
          if (x3 === x1 || x3 === x2) continue;
          var C = c[x3], l2 = dist(B, C);
          if (l1 < 1 || l2 < 1) continue;
          var ratio = (l1 / l2) / want;
          if (ratio < 0.4 || ratio > 2.6) continue;
          var cr = (B.x - A.x) * (C.y - B.y) - (B.y - A.y) * (C.x - B.x);
          if ((cr > 0) !== sgn) continue;
          var cosv = ((A.x - B.x) * (C.x - B.x) + (A.y - B.y) * (C.y - B.y)) / (l1 * l2);
          if (Math.abs(cosv) > 0.75) continue;
          var sz = [A.side, B.side, C.side];
          if (Math.max.apply(null, sz) > 2.6 * Math.min.apply(null, sz)) continue;
          var pred = { x: A.x + C.x - B.x, y: A.y + C.y - B.y, side: B.side };
          var dst3 = [null, null, null, null]; dst3[i1] = A; dst3[i2] = B; dst3[i3] = C; dst3[m] = pred;
          if (!quadSane(dst3, im)) continue;
          var H3 = homography(fids, dst3);
          if (!H3) continue;
          var f3 = fit(im, H3, true, m), anch3 = true;
          // look for the fourth square where the page's shape puts it: found, it is a real corner and the mapping is better for it
          var c4 = findNear(im, pred, 0.14 * Math.max(l1, l2), (A.side + B.side + C.side) / 3);
          if (c4) {
            var dst4 = [null, null, null, null]; dst4[i1] = A; dst4[i2] = B; dst4[i3] = C; dst4[m] = c4;
            var H4 = quadSane(dst4, im) ? homography(fids, dst4) : null;
            if (H4) { var f4 = fit(im, H4, true); if (f4 > f3) { H3 = H4; f3 = f4; dst3 = dst4; anch3 = false; } }
          }
          api_last.t3 = (api_last.t3 || []).concat([Math.round(f3 * 100) / 100]);
          if (f3 > -0.45) out.push({ H: H3, fit: f3, corners: dst3, how: anch3 ? "3" : "3+", anchors: fids.map(function (fp, ix) { return { page: fp, img: dst3[ix], w: 3 }; }).filter(function (an, ix) { return !anch3 || ix !== m; }) });
        }
      }
    }
    out.sort(function (p1, p2) { return p2.fit - p1.fit; });
    return out.slice(0, 40);
  }
  /* The best page in the picture, as before (corners only, no code): {H, corners, fit} or null. */
  function locate(im) {
    var hy = hypotheses(im, null);
    return hy.length && hy[0].fit >= 0.25 ? hy[0] : null;
  }

  /* ------------------------------------------------------------ reading the boxes ------------------------------------------------------------ */
  function pct(arr, p) { var s = Array.prototype.slice.call(arr).sort(function (a, b) { return a - b; }); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))] : 0; }

  // Points round a box outline (on the printed line) and just outside it, in page mm.
  function outlinePts(bx, off) {
    var pts = [], o = off || 0, x0 = bx.x + 0.22 - o, x1 = bx.x + bx.w - 0.22 + o, y0 = bx.y + 0.22 - o, y1 = bx.y + bx.h - 0.22 + o;
    for (var i = 1; i <= 5; i++) { var t = i / 6; pts.push({ x: x0 + (x1 - x0) * t, y: y0 }, { x: x0 + (x1 - x0) * t, y: y1 }); }
    for (var j = 1; j <= 2; j++) { var u = j / 3; pts.push({ x: x0, y: y0 + (y1 - y0) * u }, { x: x1, y: y0 + (y1 - y0) * u }); }
    return pts;
  }
  // How strongly the printed outlines of these boxes sit at offset (dx, dy): outside paper minus outline ink.
  function outlineScore(im, H, bxs, dx, dy) {
    var s = 0;
    for (var i = 0; i < bxs.length; i++) {
      var b = { x: bxs[i].x + dx, y: bxs[i].y + dy, w: bxs[i].w, h: bxs[i].h };
      var on = outlinePts(b, 0), out = outlinePts(b, 0.95);
      for (var k = 0; k < on.length; k++) {
        var a = samplePage(im, H, on[k].x, on[k].y), c = samplePage(im, H, out[k].x, out[k].y);
        if (a < 0 || c < 0) return -1e9;
        s += c - a;
      }
    }
    return s;
  }
  function align(im, H, bxs, range, step) {
    var best = { dx: 0, dy: 0, s: outlineScore(im, H, bxs, 0, 0) };
    for (var dy = -range; dy <= range + 1e-9; dy += step) for (var dx = -range; dx <= range + 1e-9; dx += step) {
      var s = outlineScore(im, H, bxs, dx, dy);
      if (s > best.s) best = { dx: dx, dy: dy, s: s };
    }
    return best;
  }

  /* One row of four boxes lined up on its own printed outlines. A box's outline score is how plainly its edge shows against the
     paper just outside it; the row's score is the mean of its two plainest boxes, so a row with two boxes coloured in (whose ink
     spills over the outline) still lines up on the other two. Returns {dx, dy, oc}: oc = the row's outline score in units of the
     paper-to-black span (0.25 or more is a row that is plainly lined up; under 0.12 the outlines are not where we looked). */
  function alignRow(im, H, four, range, step, span) {
    function rowScore(dx, dy) {
      var sc = [];
      for (var i = 0; i < four.length; i++) {
        var sI = outlineScore(im, H, [{ x: four[i].x + dx, y: four[i].y + dy, w: four[i].w, h: four[i].h }], 0, 0);
        if (sI <= -1e8) return -1e9;
        sc.push(sI);
      }
      sc.sort(function (a, b) { return b - a; });
      return (sc[0] + sc[1]) / 2;
    }
    var best = { dx: 0, dy: 0, s: rowScore(0, 0) };
    for (var dy = -range; dy <= range + 1e-9; dy += step) for (var dx = -range; dx <= range + 1e-9; dx += step) {
      var v = rowScore(dx, dy);
      if (v > best.s) best = { dx: dx, dy: dy, s: v };
    }
    best.oc = best.s > -1e8 ? best.s / (14 * Math.max(8, span)) : 0;
    return best;
  }

  /* A round block's printed frame (0.5 mm line), points on it, just outside and just inside. Pen marks never reach it (the boxes
     sit 4 mm or more inside), so it lines the block up even when the boxes are full of ink spilling past their edges. */
  function frameScore(im, H, blk, dx, dy, fw) {
    var B = S.BLOCK, x0 = blk.x + dx, y0 = blk.y + dy, x1 = x0 + B.w, y1 = y0 + B.h, s = 0, n = 0;
    // fw = the frame's line in mm (by design): the middle of the line, 0.95 mm past its outside, 0.55 mm past its inside
    var hw = (fw || 0.5) / 2, po = hw + 0.95, pi = hw + 0.55;
    function edge(ax, ay, ox, oy) {
      var on = samplePage(im, H, ax, ay), out = samplePage(im, H, ax + ox * po, ay + oy * po), inn = samplePage(im, H, ax - ox * pi, ay - oy * pi);
      if (on < 0 || out < 0 || inn < 0) return false;
      s += (out + inn) / 2 - on; n++; return true;
    }
    var tot = 0;
    for (var i = 1; i < 12; i++) {
      var t = i / 12;
      edge(x0 + hw, y0 + B.band + (B.h - B.band) * t, -1, 0);
      edge(x1 - hw, y0 + B.band + (B.h - B.band) * t, 1, 0);
      edge(x0 + B.w * t, y1 - hw, 0, 1);
      tot += 3;
    }
    // part of the frame off the photo (a close crop) is left out; most of it off the photo is not a block we can find
    return n >= 0.6 * tot ? s / Math.max(1, n) : -1e9;
  }
  /* A round block lined up as a whole, anywhere within 12 mm of where the mapping puts it: its printed frame AND the outlines of
     its boxes together (the boxes repeat every row, so on their own they could lock a row out; with the frame and the block's
     own header they cannot). {dx, dy, s}: s = how plainly it found the block, in units of the paper-to-black span. */
  function alignBlock(im, H, blk, list, fw, span) {
    var sp = Math.max(8, span), sparse = list.filter(function (b, i) { return (b.row % 3 === 0) && b.opt % 2 === 0; }), all = list;
    function score(dx, dy, bxs) {
      var f = frameScore(im, H, blk, dx, dy, fw);
      if (f <= -1e8) return -1e9;
      var o = outlineScore(im, H, bxs.map(function (b) { return { x: b.x, y: b.y, w: b.w, h: b.h }; }), dx, dy);
      if (o <= -1e8) return -1e9;
      // a mapping that is nearly right is the likelier: a small pull towards where it says the block is
      return f / sp + o / (bxs.length * 14 * sp) - 0.006 * (Math.abs(dx) + Math.abs(dy));
    }
    /* a printed line is under half a millimetre wide and its score swings from plain to nothing within a millimetre, so the
       search steps by half a millimetre round where the mapping puts the block and, only when that finds nothing plain, by a
       whole one out to 14 mm */
    var best = { dx: 0, dy: 0, s: score(0, 0, sparse) }, dx, dy, v;
    for (dy = -6; dy <= 6.001; dy += 0.5) for (dx = -6; dx <= 6.001; dx += 0.5) { v = score(dx, dy, sparse); if (v > best.s) best = { dx: dx, dy: dy, s: v }; }
    if (best.s < 0.3) for (dy = -14; dy <= 14.001; dy += 1) for (dx = -14; dx <= 14.001; dx += 1) { if (Math.abs(dx) <= 6 && Math.abs(dy) <= 6) continue; v = score(dx, dy, sparse); if (v > best.s) best = { dx: dx, dy: dy, s: v }; }
    var c0 = best;
    for (dy = c0.dy - 0.75; dy <= c0.dy + 0.751; dy += 0.25) for (dx = c0.dx - 0.75; dx <= c0.dx + 0.751; dx += 0.25) { v = score(dx, dy, all); if (!(best.full) || v > best.s) best = { dx: dx, dy: dy, s: v, full: true }; }
    return best;
  }
  function frameAlign(im, H, blk, fw) {
    var best = { dx: 0, dy: 0, s: frameScore(im, H, blk, 0, 0, fw) };
    for (var dy = -3; dy <= 3.001; dy += 0.25) for (var dx = -3; dx <= 3.001; dx += 0.25) {
      var v = frameScore(im, H, blk, dx, dy, fw);
      if (v > best.s) best = { dx: dx, dy: dy, s: v };
    }
    return best;
  }

  /* The page mapping, corrected on the printed frames of the four round blocks (INBOX 394). Corner squares fix a page that is
     flat; a page that is curled, tilted, or whose fourth corner is only guessed is out by millimetres at the far side, and a box
     is only 5 mm tall. Each block's frame is searched for round where the mapping puts it, and the mapping is fitted again through
     the squares that were really seen (anchors), the code, and every frame found. Frames that cannot be found (a hand over them,
     a very soft photo) are left out. Returns {H, found: how many blocks}. */
  function refineFrames(im, H, anchors, fw, span, wide) {
    var B = S.BLOCK, found = 0, sc = 0;
    var PLAN = [{ rg: wide ? 15 : 9, st: wide ? 1.25 : 1.5, fine: 0.75 }, { rg: 3, st: 0.5, fine: 0.25 }, { rg: 1.5, st: 0.25, fine: 0 }];
    for (var it = 0; it < PLAN.length; it++) {
      var src = [], dst = [], wt = [], pl = PLAN[it];
      (anchors || []).forEach(function (a) { src.push(a.page); dst.push(a.img); wt.push(a.w || 1); });
      found = 0; sc = 0;
      for (var i = 0; i < 4; i++) {
        var blk = { x: B.xs[i % 2], y: B.ys[i < 2 ? 0 : 1] }, best = null, dx, dy, v;
        for (dy = -pl.rg; dy <= pl.rg + 0.001; dy += pl.st) for (dx = -pl.rg; dx <= pl.rg + 0.001; dx += pl.st) { v = frameScore(im, H, blk, dx, dy, fw); if (!best || v > best.s) best = { dx: dx, dy: dy, s: v }; }
        if (pl.fine && best) {
          var c0 = best;
          for (dy = c0.dy - pl.fine; dy <= c0.dy + pl.fine + 0.001; dy += 0.25) for (dx = c0.dx - pl.fine; dx <= c0.dx + pl.fine + 0.001; dx += 0.25) { v = frameScore(im, H, blk, dx, dy, fw); if (v > best.s) best = { dx: dx, dy: dy, s: v }; }
        }
        if (!best || best.s < 0.12 * span) continue;
        found++; sc += best.s / span;
        [[0, 0], [B.w, 0], [B.w, B.h], [0, B.h]].forEach(function (c) {
          src.push({ x: blk.x + c[0], y: blk.y + c[1] });
          dst.push(apply(H, blk.x + c[0] + best.dx, blk.y + c[1] + best.dy));
          wt.push(1.5);
        });
      }
      if (found < 3) return { H: H, found: found, sc: found ? sc / found : 0 };
      var H2 = homographyLS(src, dst, wt);
      if (!H2) return { H: H, found: found, sc: sc / found };
      H = H2;
    }
    return { H: H, found: found, sc: found ? sc / found : 0 };
  }

  // One box: {L, cover, mean} from the interior samples. P = this row's paper, K = the printed black, both in grey levels.
  /* The box's sample grid, as darkness (-1 = off the photo), always the same length and order for boxes of one size, so a row's
     four boxes line up point for point. dense: every 0.25 mm, 0.9 mm in (ticks); else 13 x 6 over the middle (colour in). */
  function grid(im, H, b, P, K, dense) {
    var out = [], span = Math.max(8, P - K), v;
    if (dense) {
      var nx = Math.floor((b.w - 1.8) / 0.25 + 1e-9), ny = Math.floor((b.h - 1.8) / 0.25 + 1e-9);
      for (var yy = 0; yy <= ny; yy++) for (var xx = 0; xx <= nx; xx++) {
        v = samplePage(im, H, b.x + 0.9 + xx * 0.25, b.y + 0.9 + yy * 0.25);
        out.push(v < 0 ? -1 : Math.max(0, Math.min(1.2, (P - v) / span)));
      }
      return out;
    }
    for (var j = 0; j < 6; j++) for (var i = 0; i < 13; i++) {
      v = samplePage(im, H, b.x + 1.3 + (b.w - 2.6) * i / 12, b.y + 1.15 + (b.h - 2.3) * j / 5);
      out.push(v < 0 ? -1 : Math.max(0, Math.min(1.2, (P - v) / span)));
    }
    return out;
  }
  /* DESIGN 3 prints the question's number faintly inside each of its boxes (INBOX 384). It is the same in all four boxes of a row,
     so the row's own copy is taken away: point by point, the lightest of the four boxes (capped at what a faint grey can be, so a
     row coloured in all four times still reads as four boxes coloured). */
  function template(grids, cap) {
    var n = grids[0].length, t = [];
    for (var i = 0; i < n; i++) {
      var m = 9;
      for (var g = 0; g < grids.length; g++) { var v = grids[g][i]; if (v >= 0 && v < m) m = v; }
      t.push(m === 9 ? 0 : Math.min(cap, m));
    }
    return t;
  }
  function less(gr, tpl) {
    var ds = [];
    for (var i = 0; i < gr.length; i++) if (gr[i] >= 0) ds.push(tpl ? Math.max(0, gr[i] - tpl[i]) : gr[i]);
    return ds;
  }
  function measure(im, H, b, P, K, tpl) {
    var ds = less(grid(im, H, b, P, K, false), tpl), span = Math.max(8, P - K);
    var L = pct(ds, 0.9), half = Math.max(0.08, L * 0.5), cov = 0, sum = 0;
    for (var k = 0; k < ds.length; k++) { if (ds[k] > half) cov++; sum += ds[k]; }
    /* The four places a cross never inks: between its arms, at the middle of each side. A coloured box is dark there too.
       gaps = the second lightest of the four, as darkness (low = a hole in the colouring = a cross, a tick or a part fill). */
    var holes = [[0.06, 0.5], [0.94, 0.5], [0.5, 0.06], [0.5, 0.94]], hv4 = [];
    for (var hq = 0; hq < 4; hq++) {
      var hs = 0, hn = 0;
      for (var a = -1; a <= 1; a++) for (var c = -1; c <= 1; c++) {
        var hx = b.x + 1.3 + (b.w - 2.6) * Math.max(0, Math.min(1, holes[hq][0] + a * 0.04)), hy = b.y + 1.15 + (b.h - 2.3) * Math.max(0, Math.min(1, holes[hq][1] + c * 0.06));
        var hv = samplePage(im, H, hx, hy);
        if (hv >= 0) { hs += Math.max(0, (P - hv) / span); hn++; }
      }
      if (hn) hv4.push(hs / hn);
    }
    // the SECOND lightest: a colour-in that stops short of one edge still passes; a cross is light on all four sides
    hv4.sort(function (p1, p2) { return p1 - p2; });
    var gaps = hv4.length >= 2 ? hv4[1] : 9;
    return { L: L, cover: ds.length ? cov / ds.length : 0, mean: ds.length ? sum / ds.length : 0, gaps: gaps };
  }
  /* One box on a TICK or SMALL-BOX sheet (INBOX 379): a tick is a thin line, so the box is sampled densely (every 0.25 mm, 0.9 mm in
     from the printed outline) and what counts is the ink it holds. {mean (all the ink, 0..1), L (its darkest 3 percent), area
     (share of the box darker than a line)}. */
  function measureInk(im, H, b, P, K, f, tpl) {
    var gr = grid(im, H, b, P, K, true), ds = [], cs = [];
    var nx = Math.floor((b.w - 1.8) / 0.25 + 1e-9);
    for (var k0 = 0; k0 < gr.length; k0++) {
      if (gr[k0] < 0) continue;
      var d = tpl ? Math.max(0, gr[k0] - tpl[k0]) : gr[k0];
      ds.push(d);
      var u = (0.9 + (k0 % (nx + 1)) * 0.25) / b.w, w = (0.9 + Math.floor(k0 / (nx + 1)) * 0.25) / b.h;
      if (u >= 0.2 && u <= 0.8 && w >= 0.15 && w <= 0.85) cs.push(d);
    }
    /* med = the box's own paper (a tick leaves most of a box bare), so a shadow or a dim corner over the box cancels out:
       line = the ink standing above it, mid = the same in the middle of the box only (a slip of the pen clips a corner) */
    var sum = 0, med = pct(ds, 0.5), line = 0, mid = 0;
    for (var k = 0; k < ds.length; k++) { sum += ds[k]; line += Math.max(0, ds[k] - med - 0.03); }
    for (var c = 0; c < cs.length; c++) mid += Math.max(0, cs[c] - med - 0.03);
    var n = Math.max(1, ds.length), L = pct(ds, 0.97);
    return { L: L, cover: med, mean: sum / n, line: line / n, mid: cs.length ? mid / cs.length : 0, lL: L - med, gaps: 0 };
  }
  // Thresholds, kept together so the accuracy report can name them.
  /* Measured on the drawn photos (tools/test-paper-sheet-reader.js prints the spread): an empty box's darkest ink stays under 0.13;
     a faint pencil fill is 0.25 to 0.45 dark but covers the box (cover 0.8+); a light smudge is under 0.2; a tick covers about a
     fifth and a cross about two fifths. "even" = mean / L: a fill is even (0.6+), a cross is a few dark lines (under 0.55). */
  var T = { emptyL: 0.13, fillL: 0.22, fillCover: 0.62, fillMean: 0.12, fillEven: 0.5, strokeCover: 0.45, strokeL: 0.3, fillHoles: 0.45 };
  // floor: the photo's own grain, in the same 0..1 darkness (0 on a clean photo). Ink has to stand clear of it.
  function boxState(m, floor) {
    var f = floor || 0;
    if (m.L < T.emptyL + f) return "empty";
    if (m.mean < 0.045 + f * 0.5 && m.cover < 0.3 && m.L < 0.25 + f) return "empty";   // a speck, or the outline's own edge
    if (m.mean < 0.07 + f * 0.5 && m.cover < 0.35 && m.L < 0.2 + f) return "empty";    // a soft photo: the outline blurred inwards
    if (m.cover >= T.fillCover && m.mean >= T.fillMean + f * 0.6 && m.L >= T.fillL + f * 0.5 && m.mean >= T.fillEven * m.L) {
      return (m.gaps == null || m.gaps >= T.fillHoles * m.mean) ? "filled" : "unsure";
    }
    if (m.cover < T.strokeCover && m.L >= T.strokeL + f) return "mark";
    return "unsure";
  }
  /* THE QUICKER MARKS (INBOX 379): a sheet that asks for a TICK (or a small box filled with one scribble) takes ANY clear mark in
     ONE box as that answer: a tick, a line, a cross, a colour-in. It reads how much ink each box holds against the row's other
     boxes, so a stray line or a smudge (a little ink) is told from a mark (a lot more), and anything in between goes to the host.
     The printed rule does not change: two boxes marked = no point, and a change of mind (scribbling a mark out and marking another
     box) leaves two marked boxes, so it can never quietly win. mean = ink over the box, L = how dark its darkest ink is. */
  var TQ = {
    tick:  { mark: 0.03, markL: 0.15, faint: 0.012, faintL: 0.1, fill: 0.2, second: 0.5, maybe: 0.25 },
    small: { mark: 0.045, markL: 0.15, faint: 0.015, faintL: 0.1, fill: 0.2, second: 0.5, maybe: 0.25 }
  };
  /* Every measure is against the row's OWN two cleanest boxes (a blurred or dim photo darkens all four boxes alike), and a box's
     line ink against its OWN paper (a shadow across the row cancels out). A box is a mark when it holds a line (line ink and a
     dark stroke) or is coloured in (the whole box dark). Either part way there is "faint": the host looks. */
  function decideInk(ms, floor, mark) {
    var f = floor || 0, t = TQ[mark];
    // which boxes hold the most: line ink in the middle of the box, or a box coloured right in (a shadow lifts a box's own paper
    // by a tenth at most, a colour-in by half or more)
    var minC = Math.min(ms[0].cover, ms[1].cover, ms[2].cover, ms[3].cover);
    function strength(m) { return m.mid + Math.max(0, m.cover - minC - 0.15); }
    var ord = ms.map(function (m, i) { return { i: i, s: strength(m) }; }).sort(function (x, y) { return y.s - x.s; });
    var c2 = ms[ord[2].i], c3 = ms[ord[3].i];
    var bl = (c2.mid + c3.mid) / 2, bL = (c2.lL + c3.lL) / 2, bc = (c2.cover + c3.cover) / 2, bm = (c2.mean + c3.mean) / 2;
    var MARK = t.mark + f * 0.4, FAINT = t.faint + f * 0.3, ML = t.markL + f, FL = t.faintL + f;
    function ink(i) { var m = ms[i]; return Math.max(m.mid - bl, (m.cover - bc >= t.fill ? m.mean - bm : 0)); }
    function dk(i) { var m = ms[i]; return Math.max(m.lL - bL, m.cover - bc); }
    function state(i) {
      var m = ms[i], k = m.mid - bl, d = m.lL - bL;
      if (m.cover - bc >= t.fill + f && m.mean - bm >= t.fill) return "mark";                       // coloured in
      if ((k >= MARK && d >= ML) || (k >= 0.6 * MARK && d >= 2 * ML)) return "mark";                  // a line: a tick, a slash, a cross
      return ((k >= FAINT && d >= 0.05 + f * 0.5) || d >= FL || m.cover - bc >= 0.08 + f) ? "faint" : "empty";
    }
    var st = [0, 1, 2, 3].map(state), out = { states: st, answer: -1, status: "blank", guess: -1, why: "" };
    var marked = [], faint = [];
    st.forEach(function (s2, i) { if (s2 === "mark") marked.push(i); else if (s2 === "faint") faint.push(i); });
    marked.sort(function (x, y) { return ink(y) - ink(x); });
    if (marked.length >= 3) { out.status = "two"; out.why = "two"; return out; }
    if (!marked.length) {
      if (faint.length) { out.status = "check"; out.guess = faint.length === 1 ? faint[0] : ord[0].i; out.why = "faint mark"; return out; }
      // nothing passes the bar, but one box holds clearly more line than the rest (a light pencil tick on a dim photo): the host looks
      var A = ms[ord[0].i], B = ms[ord[1].i];
      var C = ms[ord[2].i];
      if ((A.mid - bl >= 0.008 && A.mid - bl >= 2.5 * Math.max(0.003, B.mid - bl) && A.lL - bL >= 0.04) || (A.mid - bl >= 0.012 && A.mid >= 2.2 * Math.max(0.004, B.mid))) { out.status = "check"; out.guess = ord[0].i; out.why = "faint mark"; }
      else if (A.mid - bl >= 0.012 && B.mid >= 2 * Math.max(0.004, C.mid)) { out.status = "check"; out.guess = -1; out.why = "faint marks"; }   // two boxes alike above the rest
      return out;
    }
    var M = marked[0];
    if (marked.length === 2) {
      var M2 = marked[1], mM = Math.max(ms[M].mid, 1e-3);
      // a real second answer sits IN its box (a slip of the pen clips a corner) and has dark ink of its own (not a grey wash)
      var inBox = ms[M2].mid >= 0.35 * mM || ms[M2].cover - bc >= t.fill;
      // a small box asks to be FILLED: a filled box beside a thin line through another one is a slip of the pen until the host says
      function filled(i) { return ms[i].cover - bc >= t.fill; }
      if (mark === "small" && filled(M) !== filled(M2)) { out.status = "check"; out.guess = filled(M) ? M : M2; out.why = "second mark"; return out; }
      if (inBox && ink(M2) >= t.second * ink(M) && dk(M2) >= 0.5 * dk(M)) { out.status = "two"; out.why = "two"; return out; }
      // a box scribbled out holds far more ink than a tick, so "tick, scribble it out, tick another" fails the ink test above:
      // a second mark in its box as dark as the first, with a tick's worth of ink, is a second answer all the same
      if (inBox && dk(M2) >= 0.6 * dk(M) && ink(M2) >= 0.09 + f * 0.4) { out.status = "two"; out.why = "two"; return out; }
      out.status = "check"; out.guess = M; out.why = "second mark"; return out;
    }
    // one mark. Another box with a line of its own goes to the host; a grey wash with no line in it (a smudge) does not count.
    var near = faint.filter(function (i) {
      var d = ms[i].lL - bL, wash = d < 0.25 * dk(M) && d < FL + 0.05;
      return !wash && (ink(i) >= Math.max(FAINT, t.maybe * ink(M)) || d >= Math.max(FL, 0.5 * dk(M)));
    });
    if (near.length) { out.status = "check"; out.guess = M; out.why = "faint second"; return out; }
    out.status = "one"; out.answer = M; return out;
  }

  /* A row's four boxes to the question's answer.
     status: "one" (answer = 0..3), "blank" (nothing), "two" (two or more coloured: no point), "check" (the host decides; guess) */
  function decideRow(ms, floor, mark) {
    if (mark === "tick" || mark === "small") return decideInk(ms, floor, mark);
    var st = ms.map(function (m) { return boxState(m, floor); }), filled = [], marks = [], unsure = [];
    st.forEach(function (s, i) { if (s === "filled") filled.push(i); else if (s === "mark") marks.push(i); else if (s === "unsure") unsure.push(i); });
    var out = { states: st, answer: -1, status: "blank", guess: -1, why: "" };
    if (filled.length >= 2) {
      // a second "fill" far lighter than the first (a smudge, a pencil rest) is for the host to call, not the printed rule
      var means = filled.map(function (i) { return ms[i].mean; }), top = Math.max.apply(null, means);
      var weak = filled.filter(function (i) { return ms[i].mean < 0.35 * top && ms[i].L < 0.45; });
      if (weak.length && filled.length - weak.length === 1) {
        out.status = "check"; out.guess = filled.filter(function (i) { return weak.indexOf(i) < 0; })[0]; out.why = "smudge"; return out;
      }
      out.status = "two"; out.why = "two"; return out;
    }
    if (filled.length === 1 && !marks.length && !unsure.length) {
      // a second box that is clearly inked compared with the empty ones, but not enough to call coloured: let the host see it
      var f = ms[filled[0]], others = ms.filter(function (m, i) { return i !== filled[0]; });
      var worst = Math.max.apply(null, others.map(function (m) { return m.mean; }));
      if (worst > Math.max(0.09 + (floor || 0), f.mean * 0.42)) { out.status = "check"; out.guess = filled[0]; out.why = "faint second"; return out; }
      out.status = "one"; out.answer = filled[0]; return out;
    }
    if (!filled.length && !marks.length && !unsure.length) {
      // "nothing" but one box stands out from the other three (a faint tick in a grainy photo): the host looks
      var order = ms.map(function (m, i) { return { i: i, m: m.mean, L: m.L }; }).sort(function (a, b) { return b.m - a.m; });
      var rest = (order[1].m + order[2].m + order[3].m) / 3;
      if (order[0].m >= 0.06 && order[0].L >= 0.17 && (order[0].m >= 2.5 * Math.max(0.01, rest) || (order[0].m >= 1.6 * rest && order[0].L >= 1.6 * Math.max(ms[order[1].i].L, ms[order[2].i].L, ms[order[3].i].L)))) { out.status = "check"; out.guess = order[0].i; out.why = "faint mark"; }
      return out;
    }
    out.status = "check";
    out.guess = filled.length === 1 ? filled[0] : (marks.length === 1 && !unsure.length ? marks[0] : (unsure.length === 1 && !marks.length ? unsure[0] : -1));
    out.why = marks.length ? "tick or cross" : "not sure";
    return out;
  }

  /* THE COLOUR-IN SHEET, READ AGAINST ITS OWN BLANK BOXES (INBOX 394). A block holds 40 boxes and most are empty, so the block's
     own median box, point by point, is what an empty box looks like in THIS photo: its printed outline, the light across it, a
     soft edge. Every box is read as what stands above that, in units of the photo's own noise, so a grey Sharpie dash on a dim
     photo counts exactly as a black felt-tip scribble does on a bright one: no fixed darkness is ever asked for. Any clear ink in
     one box (colour-in, tick, cross, a quick scribble) is that answer; ink in two is "two" (no point); a doubt is a CHECK. */
  function fgrid(im, H, b, P, K, tall) {
    /* the middle of the box only (a fifth in from each side): the box's own outline never enters it, even when the row is a
       millimetre out, and a mark that counts (a colour-in, a tick, a cross, one quick scribble) always passes through the middle.
       tall = most of the box's height: it sees a mark a row that is a little out would have missed (and a neighbour's stray ink,
       so it can only ever make a row a CHECK, never an answer) */
    var span = Math.max(8, P - K), out = [], off = 0;
    var mx = Math.max(1.1, 0.15 * b.w), my = Math.max(1.5, 0.28 * b.h);   // in from each side, in mm: never nearer the outline than a mm
    var nx = Math.floor((b.w - 2 * mx) / 0.5 + 1e-9), ny = Math.floor((b.h - 2 * my) / 0.5 + 1e-9);
    for (var yy = 0; yy <= ny; yy++) for (var xx = 0; xx <= nx; xx++) {
      var v = samplePage(im, H, b.x + mx + xx * 0.5, b.y + my + yy * 0.5);
      if (v < 0) { off++; out.push(-1); } else out.push(Math.max(0, Math.min(1.2, (P - v) / span)));
    }
    out.off = off / out.length; out.nx = nx + 1;
    return out;
  }
  var DIM = { paper: 85, contrast: 70 };   // the paper's own brightness (the ink channel, 0..255) and its span to the printed black: under either, the light is too bad to read marks
  var BLOCKT = { s: 0.25, oc: 0.2 };   // a round block found plainly (frame + boxes, in paper-to-black units), and a row's outlines plain
  var FILLT = { strongFrac: 0.3, strongL: 0.2, markFrac: 0.05, markL: 0.1, faintFrac: 0.1, faintL: 0.1, faintMean: 0.03, sigmaFloor: 0.02 };
  function fillStats(grids, sigma0) {
    var n = grids[0][0].length, T = [], i, j;
    for (i = 0; i < n; i++) {
      var col = [];
      grids.forEach(function (gs) { gs.forEach(function (g) { if (g[i] >= 0) col.push(g[i]); }); });
      T.push(col.length ? pct(col, 0.4) : 0);
    }
    var res = [];
    grids.forEach(function (gs) { gs.forEach(function (g) { for (j = 0; j < n; j++) if (g[j] >= 0) res.push(Math.abs(g[j] - T[j])); }); });
    var sigma = Math.max(FILLT.sigmaFloor, 1.48 * pct(res, 0.5)), thr = Math.max(0.08, 4 * sigma);
    return { sigma: sigma, rows: grids.map(function (gs) {
      return gs.map(function (g) {
        var cnt = 0, sum = 0, rs = [], seen = 0, cols = {};
        for (var k = 0; k < n; k++) {
          if (g[k] < 0) continue;
          var d0 = Math.max(0, g[k] - T[k]); seen++;
          rs.push(d0); sum += d0;
          if (d0 > thr) { cnt++; cols[k % (g.nx || n)] = 1; }
        }
        // cols = how many columns of the box's middle hold ink: a mark runs across the box, a printed edge a hair out is one column
        return { L: pct(rs, 0.95), cover: seen ? cnt / seen : 0, mean: seen ? sum / seen : 0, gaps: 0, off: g.off, cols: Object.keys(cols).length };
      });
    }) };
  }
  function readBlockFill(im, H, infos, D, mark) {
    function build(tall) {
      return infos.map(function (inf) {
        var gs = inf.four.map(function (b) { return fgrid(im, H, b, inf.Pr, inf.Kr, tall); });
        if (D.digit) {   // design 3: the row's faint number is printed in all four boxes
          /* each box has the number taken away that the OTHER three show (the lightest of them point by point), slid up to half a
             millimetre either way: a box a hair out of line with its neighbours would otherwise leave the number's edge behind */
          gs = gs.map(function (g, bi) {
            var t = template(gs.filter(function (z, zi) { return zi !== bi; }), 0.4), nx = g.nx, best = null;
            for (var sy = -1; sy <= 1; sy++) for (var sx = -1; sx <= 1; sx++) {
              var tot = 0, o = g.map(function (v, i) {
                if (v < 0) return v;
                var xx = i % nx + sx, yy = Math.floor(i / nx) + sy, j = yy * nx + xx;
                var tv = (xx < 0 || xx >= nx || yy < 0 || j >= g.length) ? 0 : t[j];
                var r = Math.max(0, v - tv); tot += r; return r;
              });
              if (!best || tot < best.tot) best = { tot: tot, o: o };
            }
            best.o.off = g.off; best.o.nx = g.nx; return best.o;
          });
        }
        return gs;
      });
    }
    var A = fillStats(build(false));
    return A.rows.map(function (ms, ri) { return { ms: ms, d: decideFill(ms, A.sigma, infos[ri].oc) }; });
  }
  function decideFill(ms, sigma, oc) {
    var Tt = FILLT, st = ms.map(function (m) {
      if (m.off > 0.15) return "off";
      if (m.cols < 2) return m.L >= 0.5 ? "faint" : "empty";   // one column of ink is the box's own printed edge a hair out, never a mark
      if (m.cover >= Tt.strongFrac && m.L >= Math.max(Tt.strongL, 6 * sigma)) return "filled";
      if (m.cover >= Tt.markFrac && m.L >= Math.max(Tt.markL, 5 * sigma)) return "mark";
      if (m.cover >= Tt.faintFrac && m.L >= Math.max(Tt.faintL, 3.5 * sigma) && m.mean >= Tt.faintMean) return "faint";
      return "empty";
    });
    var out = { states: st, answer: -1, status: "blank", guess: -1, why: "" };
    /* a row whose outlines are only half plain (oc under 0.25) may have its boxes a little out: a mark that is not plainly coloured
       in is never taken as an answer there (a grey Sharpie dash can slip between sampling and box), the host looks */
    var shaky = oc < 0.25;
    /* a box beside a plainly marked one is judged against it: ink under a twelfth of the strongest is the paper's own texture or a
       printed edge (nothing), under a third of it is a smudge (the host looks) */
    var topMean = 0;
    st.forEach(function (s0, i) { if ((s0 === "filled" || s0 === "mark") && ms[i].mean > topMean) topMean = ms[i].mean; });
    st = st.map(function (s0, i) {
      if (s0 !== "filled" && s0 !== "mark" && s0 !== "faint") return s0;
      var rt = topMean ? ms[i].mean / topMean : 1;
      if (rt >= 1) return s0;
      if (rt < 0.12) return "empty";
      if (rt < 0.33 && s0 !== "faint") return "faint";
      return s0;
    });
    out.states = st;
    var on = [], faint = [], off = [];
    st.forEach(function (s, i) { if (s === "filled" || s === "mark") on.push(i); else if (s === "faint") faint.push(i); else if (s === "off") off.push(i); });
    var strength = function (i) { return ms[i].mean; };
    on.sort(function (a, b) { return strength(b) - strength(a); });
    if (off.length) { out.status = "check"; out.why = "part of this row is not in the photo"; out.guess = on.length === 1 ? on[0] : -1; return out; }
    if (!on.length) {
      if (faint.length) { out.status = "check"; out.why = "faint mark"; out.guess = faint.length === 1 ? faint[0] : -1; }
      return out;
    }
    if (shaky && !(on.every(function (i) { return st[i] === "filled"; }) && on.length <= 2)) { out.status = "check"; out.guess = on.length === 1 ? on[0] : -1; out.why = "not sure"; return out; }
    if (on.length === 1) {
      if (faint.length) { out.status = "check"; out.guess = on[0]; out.why = "faint second"; return out; }
      out.status = "one"; out.answer = on[0]; return out;
    }
    if (on.length >= 3) { out.status = "two"; out.why = "two"; return out; }
    var a = on[0], b = on[1];
    // one clearly coloured box and a slip of a line beside it (a pen dragged across): the host looks
    if ((st[a] === "filled" && st[b] !== "filled" && ms[b].mean < 0.4 * ms[a].mean) || ms[b].mean < 0.5 * ms[a].mean) { out.status = "check"; out.guess = a; out.why = "second mark"; return out; }
    out.status = "two"; out.why = "two"; return out;
  }

  /* --------------------------------------------------------------------- read --------------------------------------------------------------------- */
  function find(img) {
    ready();
    var small = toGray(img, 720);
    var loc = locate(small);
    if (!loc) return null;
    return { corners: loc.corners.map(function (p) { return { x: p.x / small.k, y: p.y / small.k }; }), fit: loc.fit };
  }
  /* The code in the top corner. The QR box is straightened to 300 x 300 (each pixel the average of a 3 x 3 patch of the photo,
     which takes the edge off sensor noise) and handed to jsQR as it is, then sharpened, then cut to black and white at the
     middle grey, then at a local threshold: a soft or dim photo usually reads on one of the four. */
  function qrRead(src, H, jsQR) {
    if (!jsQR) return null;
    var N = 300, m = 2.4, x0 = S.HEAD.qr.x - m, y0 = S.HEAD.qr.y - m, s = S.HEAD.qr.s + 2 * m, st = s / N / 3;
    var vals = new Float32Array(N * N), lo = 255, hi = 0;
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      var px = x0 + s * (x + 0.5) / N, py = y0 + s * (y + 0.5) / N, acc = 0, n = 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var v = samplePage(src, H, px + dx * st, py + dy * st); if (v >= 0) { acc += v; n++; } }
      var w = n ? acc / n : 255;
      vals[y * N + x] = w; if (w < lo) lo = w; if (w > hi) hi = w;
    }
    var span = Math.max(1, hi - lo);
    function attempt(f) {
      var data = new Uint8ClampedArray(N * N * 4);
      for (var i = 0; i < N * N; i++) { var c = f(i); data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = c; data[i * 4 + 3] = 255; }
      try { var r = jsQR(data, N, N, { inversionAttempts: "dontInvert" }); return r && r.data ? r.data : null; } catch (e) { return null; }
    }
    var norm = function (i) { return 255 * (vals[i] - lo) / span; };
    var out = attempt(norm);
    if (out) return out;
    var sharp = new Float32Array(N * N);
    for (var y2 = 0; y2 < N; y2++) for (var x2 = 0; x2 < N; x2++) {
      var i2 = y2 * N + x2, sum = 0, c2 = 0;
      for (var a = -3; a <= 3; a += 3) for (var b = -3; b <= 3; b += 3) { var yy = y2 + a, xx = x2 + b; if (yy >= 0 && xx >= 0 && yy < N && xx < N) { sum += vals[yy * N + xx]; c2++; } }
      sharp[i2] = vals[i2] + 1.6 * (vals[i2] - sum / c2);
    }
    out = attempt(function (i) { return 255 * (sharp[i] - lo) / span; });
    if (out) return out;
    var mid = (lo + hi) / 2;
    out = attempt(function (i) { return vals[i] < mid ? 0 : 255; });
    if (out) return out;
    var I = new Float64Array((N + 1) * (N + 1));
    for (var y3 = 0; y3 < N; y3++) { var row = 0; for (var x3 = 0; x3 < N; x3++) { row += vals[y3 * N + x3]; I[(y3 + 1) * (N + 1) + x3 + 1] = I[y3 * (N + 1) + x3 + 1] + row; } }
    var R = 14;
    return attempt(function (i) {
      var y4 = Math.floor(i / N), x4 = i % N, ya = Math.max(0, y4 - R), yb = Math.min(N, y4 + R + 1), xa = Math.max(0, x4 - R), xb = Math.min(N, x4 + R + 1);
      var mm = (I[yb * (N + 1) + xb] - I[ya * (N + 1) + xb] - I[yb * (N + 1) + xa] + I[ya * (N + 1) + xa]) / ((yb - ya) * (xb - xa));
      return vals[i] < mm - 2 ? 0 : 255;
    });
  }
  /* Sensor noise in grey levels, from neighbouring pixels on the plain paper of the margins. */
  function noiseOf(im, H) {
    var d = [], step = 1 / Math.max(0.5, (apply(H, 1, 0).x - apply(H, 0, 0).x) || 1);
    checks();
    CHECK_LIGHT.forEach(function (p) {
      var a = apply(H, p.x, p.y), v1 = sample(im, a.x, a.y), v2 = sample(im, a.x + 1, a.y), v3 = sample(im, a.x, a.y + 1);
      if (v1 >= 0 && v2 >= 0 && v3 >= 0) d.push(Math.abs(v1 - v2), Math.abs(v1 - v3));
    });
    return pct(d, 0.5) * 1.48 / Math.SQRT2;   // median absolute difference -> one pixel's standard deviation
  }
  function smooth(im, r) {
    var w = im.w, h = im.h, g = im.g, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (var y = 0; y < h; y++) { var acc = 0, n = 0; for (var x = -r; x < w; x++) { if (x + r < w) { acc += g[y * w + x + r]; n++; } if (x - r - 1 >= 0) { acc -= g[y * w + x - r - 1]; n--; } if (x >= 0) tmp[y * w + x] = acc / n; } }
    for (var x2 = 0; x2 < w; x2++) { var acc2 = 0, n2 = 0; for (var y2 = -r; y2 < h; y2++) { if (y2 + r < h) { acc2 += tmp[(y2 + r) * w + x2]; n2++; } if (y2 - r - 1 >= 0) { acc2 -= tmp[(y2 - r - 1) * w + x2]; n2--; } if (y2 >= 0) out[y2 * w + x2] = acc2 / n2; } }
    return { w: w, h: h, g: out, k: im.k };
  }
  function layoutFromCode(code) {
    var s = String(code || "");
    var at = s.toLowerCase().lastIndexOf("/c/");
    if (at >= 0) s = s.slice(at + 3);
    s = s.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
    if (s.length !== 17 || s[0] !== "T") return null;
    // the letter: which rounds, which design, which mark (vp-papersheet.js LETTERS); the seal covers it, so it cannot be swapped
    var info = S.sheetOf(s.charAt(8));
    if (!info) return null;
    return { layout: info.layout, design: info.design, mark: info.mark, letter: s.charAt(8), no: parseInt(s.slice(5, 8), 10) };
  }

  /* The code, found anywhere in the whole photo: {data, pts} with pts = the code's four corners (the page's top-right box, in the
     code's own order, so any way up) in the photo's own pixels, or null. A soft or far one reads at one size and not another. */
  function qrScan(img, jsQR, working) {
    if (!jsQR) return null;
    for (var t = 0; t < working.length; t++) {
      var im = working[t];
      if (!im) continue;
      var d = new Uint8ClampedArray(im.w * im.h * 4);
      for (var i = 0, n = im.w * im.h; i < n; i++) { var c = im.g[i]; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = c; d[i * 4 + 3] = 255; }
      var r = null;
      try { r = jsQR(d, im.w, im.h, { inversionAttempts: "dontInvert" }); } catch (e) { r = null; }
      if (r && r.data && layoutFromCode(r.data)) {
        var L = r.location;
        return { data: r.data, pts: [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner].map(function (q) { return { x: q.x / im.k, y: q.y / im.k }; }) };
      }
    }
    return null;
  }
  /* Where the page is, and the code: the code's own place in the photo and the corner squares together (INBOX 394). The picture
     is tried small first and then bigger (a sheet far across the table has squares too small for the small one). The best few
     mappings are each asked for the code through the mapping: one that reads is the page, whatever else fits. */
  function findPage(img, small, full, qsrc, jsQR, typed) {
    api_last.find = [];
    var qr = qrScan(img, jsQR, [full, toGray(img, 1000), qsrc !== full ? qsrc : null]);
    var pimg = pct(full.g.length > 20000 ? Array.prototype.filter.call(full.g, function (v, ix) { return ix % 7 === 0; }) : full.g, 0.9);
    var span = Math.max(20, 0.75 * pimg);
    var ims = [small, full];
    for (var w = 0; w < ims.length; w++) {
      var im = ims[w], kk = full.k / im.k;
      var qp = qr ? qr.pts.map(function (q) { return { x: q.x * im.k, y: q.y * im.k }; }) : null;
      var hy = hypotheses(im, qp), best = null;
      api_last.find.push({ im: im.w + "x" + im.h, qr: !!qr, n: hy.length, top: hy.slice(0, 3).map(function (q) { return Math.round(q.fit * 100) / 100 + q.how; }) });
      for (var i = 0; i < Math.min(14, hy.length); i++) {
        var h = hy[i], code = null;
        var anchors = (h.anchors || []).map(function (a) { return { page: a.page, img: { x: a.img.x * kk, y: a.img.y * kk }, w: a.w }; });
        var ref = refineFrames(full, scaleH(h.H, kk), anchors, 0.9, span);
        // the code through the mapping: the code itself found in the photo lies where this mapping puts it, or it reads from the straightened box
        if (typed) code = typed;
        else if (qr && qrAgrees(scaleH(h.H, kk), qr.pts, full.k)) code = qr.data;
        else if (jsQR && i < 8) { code = qrRead(qsrc, scaleH(h.H, qsrc.k / im.k), jsQR); if (code && !layoutFromCode(code)) code = null; }
        var ev = (code ? 2 : 0) + ref.found * 0.25 + Math.min(1, ref.sc) + Math.max(0, h.fit) * 0.5;
        var ok = (code && (ref.found >= 2 || h.fit >= 0.1 || h.how.indexOf("code") === 0)) || (ref.found >= 3 && ref.sc >= 0.22 && h.fit >= 0.25);
        api_last.find.push({ i: i, how: h.how, fit: Math.round(h.fit * 100) / 100, fr: ref.found, sc: Math.round(ref.sc * 100) / 100, code: !!code, ev: Math.round(ev * 100) / 100, ok: ok });
        if (ok && (!best || ev > best.ev)) best = { loc: { H: h.H, fit: h.fit, how: h.how + "/" + ref.found, anchors: (h.anchors || []), corners: S.fidCentres().map(function (f) { return apply(h.H, f.x, f.y); }) }, im: im, code: code, ev: ev, refined: true };
      }
      if (best) return best;
    }
    return null;
  }
  /* The code's four corners (qrPts, the photo's own pixels, k = that photo's scale) against where this mapping puts the code's box:
     the same place, within a quarter of the code's side, is the same sheet the same way up. */
  function qrAgrees(H, qrPts, k) {
    var q = S.HEAD.qr, box = [{ x: q.x, y: q.y }, { x: q.x + q.s, y: q.y }, { x: q.x + q.s, y: q.y + q.s }, { x: q.x, y: q.y + q.s }], side = 0, err = 0;
    for (var i = 0; i < 4; i++) { var a = apply(H, box[i].x, box[i].y); err += dist(a, { x: qrPts[i].x * k, y: qrPts[i].y * k }); side += dist({ x: qrPts[i].x * k, y: qrPts[i].y * k }, { x: qrPts[(i + 1) % 4].x * k, y: qrPts[(i + 1) % 4].y * k }); }
    return (err / 4) < 0.25 * (side / 4);
  }

  function read(img, opts) {
    opts = opts || {};
    ready();
    var t0 = Date.now();
    var jsQR = opts.jsQR || root.jsQR, maxSide = opts.maxSide || 1600;
    var small = toGray(img, 720), full = toGray(img, maxSide);
    var qsrc = Math.max(img.w, img.h) > maxSide * 1.15 ? toGray(img, 3000) : full;
    var found = findPage(img, small, full, qsrc, jsQR, opts.code);
    if (!found) return { ok: false, reason: "no_corners", dbg: JSON.stringify(api_last.find), say: "Get the whole sheet in the picture, all four corner squares showing." };
    var loc = found.loc, H = scaleH(loc.H, full.k / found.im.k);
    var code = opts.code || found.code || null;
    // the printed black and the paper, from the page itself
    var ks = [], ps = [];
    S.fidCentres().forEach(function (f) { for (var a = -1.5; a <= 1.5; a += 1.5) for (var b2 = -1.5; b2 <= 1.5; b2 += 1.5) ks.push(samplePage(full, H, f.x + a, f.y + b2)); });
    checks();
    CHECK_LIGHT.forEach(function (p) { ps.push(samplePage(full, H, p.x, p.y)); });
    var K = pct(ks.filter(function (v) { return v >= 0; }), 0.5), P = pct(ps.filter(function (v) { return v >= 0; }), 0.6);
    var quality = { paper: Math.round(P), black: Math.round(K), contrast: Math.round(P - K), fit: Math.round(loc.fit * 100) / 100, how: loc.how };
    var dimT = opts.dim || DIM;   // (the proof script reads dim photos with the flash gate off, to show what the reader would have said)
    if (P - K < 28 || P < dimT.paper || P - K < dimT.contrast) return { ok: false, reason: "too_dark", say: "Too dark to read. Turn on the flash and take it again.", quality: quality };
    if (!code) code = qrRead(qsrc, scaleH(loc.H, qsrc.k / found.im.k), jsQR);
    // a dim, grainy photo: smooth the grain away before the boxes are read, and raise the floor for "there is ink here"
    var noise = noiseOf(full, H);
    quality.noise = Math.round(noise * 10) / 10;
    if (noise > 2.2) full = smooth(full, 1);
    var floor = Math.min(0.3, (noise / (P - K)) * (noise > 5 ? 1.2 : 2.2));
    quality.floor = Math.round(floor * 1000) / 1000;
    var lay = layoutFromCode(code);
    var layout = (lay && lay.layout) || opts.layout || null;
    // a typed sheet number (no code): the design and mark the venue prints now, which the Worker hands the phone
    var design = (lay && lay.design) || opts.design || 2, mark = S.markOf((lay && lay.mark) || opts.mark);
    if (!layout) return { ok: false, reason: "no_code", say: "Can't read the code in the top corner. Hold the phone a little closer.", quality: quality };
    if (opts.layout && lay && lay.layout !== opts.layout) { /* the Worker says which sheet a round is on; the code wins here */ }
    // the corner squares alone leave a curled or tilted page out by centimetres at the far side: also try the mapping corrected on the
    // printed block frames, and keep whichever lines the round's block up more plainly
    var kk = full.k / found.im.k, H0 = H;
    var ref = opts.norefine ? { H: H, found: 0 } : refineFrames(full, H, (loc.anchors || []).map(function (a) { return { page: a.page, img: { x: a.img.x * kk, y: a.img.y * kk }, w: a.w }; }), (S.DESIGNS[design] || S.DESIGNS[2]).frame, Math.max(20, P - K), true);
    quality.frames = ref.found;
    var round = opts.round | 0;
    var bxs = S.boxes(layout, round, mark, design);
    var D = S.DESIGNS[design] || S.DESIGNS[2], ink = (mark === "tick" || mark === "small");
    if (!bxs.length) return { ok: false, reason: "wrong_sheet", code: code, layout: layout, sheet: lay && lay.no, say: "Round " + round + " is not on this sheet." };
    var rows = [], byBlock = {}, blockH = {};
    bxs.forEach(function (b) { (byBlock[b.block] = byBlock[b.block] || []).push(b); });
    var blocksOf = {}; S.blocks(layout).forEach(function (b) { blocksOf[b.i] = b; });
    Object.keys(byBlock).forEach(function (bk) {
      var list = byBlock[bk];
      var fwD = (S.DESIGNS[design] || S.DESIGNS[2]).frame;
      var ba = alignBlock(full, H0, blocksOf[bk], list, fwD, P - K), H = H0;
      blockH[bk] = null;
      if (ref.found >= 3) { var ba2 = alignBlock(full, ref.H, blocksOf[bk], list, fwD, P - K); if (ba2.s > ba.s) { ba = ba2; H = ref.H; } }
      blockH[bk] = { H: scaleH(H, 1 / full.k), dx: ba.dx, dy: ba.dy, s: ba.s, refined: H !== H0 };
      var byRow = {};
      list.forEach(function (b) { (byRow[b.row] = byRow[b.row] || []).push(b); });
      var infos = [];
      var rowKeys = Object.keys(byRow).sort(function (a, b) { return a - b; });
      // pass 1: every row lined up on its own printed outlines, a little either way of the block's place
      var span0 = Math.max(8, P - K), Pr0 = P;
      var first = rowKeys.map(function (rk) {
        var four0 = byRow[rk].map(function (b) { return { q: b.q, opt: b.opt, x: b.x + ba.dx, y: b.y + ba.dy, w: b.w, h: b.h }; });
        var r1 = opts.noalign ? { dx: 0, dy: 0, s: 0, oc: 0 } : alignRow(full, H, four0, 1.5, 0.25, P - K);
        return { four0: four0, r1: r1, i: +rk };
      });
      /* a page bends gently, so neighbouring rows sit about alike: the trend of the rows that lined up plainly (the middle of
         their shifts, and their slope down the block) is where every row is looked for again, within half a millimetre */
      var good = first.filter(function (f) { return f.r1.oc >= 0.18; });
      function trend(key) {
        if (good.length < 3) return function () { return 0; };
        var sl = [];
        for (var u = 0; u < good.length; u++) for (var v = u + 1; v < good.length; v++) sl.push((good[v].r1[key] - good[u].r1[key]) / (good[v].i - good[u].i));
        var m = pct(sl, 0.5), ic = good.map(function (f) { return f.r1[key] - m * f.i; });
        var c0 = pct(ic, 0.5);
        return function (i) { return c0 + m * i; };
      }
      var tdx = trend("dx"), tdy = trend("dy");
      first.forEach(function (f, fi) {
        var four = f.four0.map(function (b) { return { q: b.q, opt: b.opt, x: b.x + tdx(f.i), y: b.y + tdy(f.i), w: b.w, h: b.h }; });
        var ra = opts.noalign ? { dx: 0, dy: 0, s: 0, oc: 0 } : alignRow(full, H, four, 0.5, 0.25, P - K);
        ra = { dx: ra.dx + tdx(f.i), dy: ra.dy + tdy(f.i), oc: ra.oc, s0: ra.s };
        four = f.four0.map(function (b) { return { q: b.q, opt: b.opt, x: b.x + ra.dx, y: b.y + ra.dy, w: b.w, h: b.h }; });
        /* and each box on its own printed outline, a millimetre either way (a bowed page drifts across a row). A box coloured in has
           lost its outline and keeps the row's place; so does one whose outline is no plainer in a new place. */
        if (!opts.noalign) four = four.map(function (b) {
          var base = outlineScore(full, H, [b], 0, 0), best = { dx: 0, dy: 0, s: base };
          // a box with ink in its middle has lost its outline under it: it keeps the row's place
          var inkd = 0;
          for (var cy = 0.3; cy <= 0.71; cy += 0.2) for (var cx = 0.3; cx <= 0.71; cx += 0.2) { var cv = samplePage(full, H, b.x + b.w * cx, b.y + b.h * cy); inkd += cv < 0 ? 0 : Math.max(0, (Pr0 - cv) / span0); }
          if (inkd / 9 > 0.25) return b;
          for (var ey = -1; ey <= 1.001; ey += 0.25) for (var ex = -1; ex <= 1.001; ex += 0.25) { var v = outlineScore(full, H, [b], ex, ey); if (v > best.s * 1.08 + 0.01 * span0) best = { dx: ex, dy: ey, s: v }; }
          return best.dx || best.dy ? { q: b.q, opt: b.opt, x: b.x + best.dx, y: b.y + best.dy, w: b.w, h: b.h } : b;
        });
        // this row's paper: the gaps between its boxes
        var gp = [];
        for (var o = 0; o < 3; o++) for (var yy = 0.25; yy <= 0.75; yy += 0.25) gp.push(samplePage(full, H, four[o].x + four[o].w + 3.5, four[o].y + four[o].h * yy));
        for (var yy2 = 0.25; yy2 <= 0.75; yy2 += 0.25) gp.push(samplePage(full, H, four[3].x + four[3].w + 2.6, four[3].y + four[3].h * yy2));
        var Pr = pct(gp.filter(function (v) { return v >= 0; }), 0.75) || P;
        infos.push({ oc: ra.oc, four: four, Pr: Pr, Kr: K * (Pr / Math.max(1, P)), shift: [Math.round((ba.dx + ra.dx) * 100) / 100, Math.round((ba.dy + ra.dy) * 100) / 100] });
      });
      /* Is the block really lined up? Its own frame and boxes found plainly (s), and every row's outlines about as plain as the
         block's middle row: one row far weaker means the lattice latched on a row or two out. Not sure = every row is the host's. */
      var ocs = infos.map(function (inf) { return inf.oc; }), ocMed = pct(ocs, 0.5);
      var blockOk = ba.s >= BLOCKT.s && ocMed >= BLOCKT.oc;
      infos.forEach(function (inf) { inf.lined = blockOk && inf.oc >= Math.max(BLOCKT.oc * 0.8, 0.5 * ocMed); });
      var fillDec = ink ? null : readBlockFill(full, H, infos, D, mark);
      infos.forEach(function (inf, ri) {
        var four = inf.four, Pr = inf.Pr, Kr = inf.Kr, ms, d;
        if (fillDec) { ms = fillDec[ri].ms; d = fillDec[ri].d; }
        else {
          // design 3: the faint number in every box of the row is taken away first (it is printed, never a mark)
          var tpl = D.digit ? template(four.map(function (b) { return grid(full, H, b, Pr, Kr, ink); }), 0.4 + floor) : null;
          ms = four.map(function (b) { return measureInk(full, H, b, Pr, Kr, floor, tpl); });
          d = decideRow(ms, floor, mark);
        }
        if (!inf.lined) d = { states: d.states, answer: -1, status: "check", guess: -1, why: "not lined up" };
        var q1 = apply(H, four[0].x - 12, four[0].y - 1), q2 = apply(H, four[3].x + four[3].w + 3, four[3].y + four[3].h + 1);
        rows.push({ pos: four.map(function (b) { return [b.x, b.y, b.w, b.h]; }), oc: Math.round(inf.oc * 1000) / 1000, shift: inf.shift, q: four[0].q, status: d.status, answer: d.answer, guess: d.guess, why: d.why, states: d.states,
          boxes: ms.map(function (m) { var o = { L: Math.round(m.L * 100) / 100, cover: Math.round(m.cover * 100) / 100, mean: Math.round(m.mean * 100) / 100, gaps: Math.round(m.gaps * 100) / 100 }; if (m.line != null) { o.line = Math.round(m.line * 1000) / 1000; o.mid = Math.round(m.mid * 1000) / 1000; o.lL = Math.round(m.lL * 100) / 100; } return o; }),
          crop: { x0: Math.min(q1.x, q2.x) / full.k, y0: Math.min(q1.y, q2.y) / full.k, x1: Math.max(q1.x, q2.x) / full.k, y1: Math.max(q1.y, q2.y) / full.k } });
      });
    });
    rows.sort(function (a, b) { return a.q - b.q; });
    return { ok: true, code: code, layout: layout, design: design, mark: mark, sheet: lay ? lay.no : null, round: round, rows: rows, quality: quality,
      corners: loc.corners.map(function (p) { return { x: p.x / found.im.k, y: p.y / found.im.k }; }), homog: scaleH(H0, 1 / full.k), blockH: blockH, ms: Date.now() - t0 };
  }

  // the leading-underscore names are for the tests and the real-photo script only
  var api = { _alignBlock: alignBlock, _outlineScore: outlineScore, _qrGuided: qrGuided, _hypotheses: hypotheses, _last: api_last, _samplePage: samplePage, _checks: checks, _fit: fit, _orderQuad: orderQuad, _quadSane: quadSane, _frameScore: frameScore, _blobs: blobs, _locate: locate, _scaleH: scaleH, read: read, find: find, toGray: toGray, homography: homography, apply: apply, decideRow: decideRow, boxState: boxState, T: T, TQ: TQ, layoutFromCode: layoutFromCode };
  root.VPSheetRead = api;
})(typeof window !== "undefined" ? window : this);
