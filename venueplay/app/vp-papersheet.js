/* vp-papersheet.js -- THE PAPER TRIVIA ANSWER SHEET, ONE GEOMETRY (INBOX 276 F, 371; 13 Nov 2026).

   Dean's design (reports/paper-marking-11nov, 12 Nov redesign): a REUSABLE A4 sheet, no venue name and no date on it, so a
   venue prints a stack once and keeps using it. "Trivia hosted by <host>" (or the venue's own name only when it has no host),
   a big sheet number, a QR the host's phone reads, four corner squares for the camera, and one colour-in box per answer.

   Every position on the sheet is HERE, in millimetres from the top-left of the A4 page, and nowhere else:
     - vp-print.js draws the sheet from it (absolute positions in mm, so the paper is exactly this geometry),
     - vp-sheetread.js reads a photo with it (corner squares -> the page, then each box),
     - tools/paper-sheet-sim.js draws test photos from it.
   Change a number here and all three move together.

   Layouts (the letter is in the QR):
     A  rounds 1 to 4, 10 questions each      B  rounds 5 to 8, 10 questions each
     C  rounds 1 and 2, 20 questions each     D  rounds 3 and 4, 20 questions each
   A night of up to 4 rounds of 10 is one A sheet. 5 to 8 rounds of 10: A then B (handed out at the break). Rounds of 11 to 20
   questions: C (and D for rounds 3 and 4). Rows past a round's own length are simply not used, which keeps the sheet reusable.

   Pure: no DOM needed for the geometry (it runs under jsc). VPPaperSheet.html() builds the printed page as a string. */
(function (root) {
  "use strict";
  var PAGE = { w: 210, h: 297 };
  // The four corner squares (top-left corner of each, and its size). The camera finds these first.
  var FID = 7;
  // 5 mm in from the paper's edge (inside every printer's margin), and 2 mm clear of the header so a square never touches it.
  var FIDS = [
    { k: "tl", x: 5, y: 5 }, { k: "tr", x: 198, y: 5 },
    { k: "br", x: 198, y: 287 }, { k: "bl", x: 5, y: 287 }
  ];
  function fidCentres() { return FIDS.map(function (f) { return { k: f.k, x: f.x + FID / 2, y: f.y + FID / 2 }; }); }

  var HEAD = { x: 14, y: 16, w: 182, h: 44, numX: 124, numW: 34, qrBoxX: 158, qr: { x: 161, y: 17.5, s: 32 } };
  /* The sheet's QR: level L, so the 44-character address fits the smallest QR (25 x 25), and each square is 1.28 mm: a phone
     video frame still reads it. It sits in its own white box where no pen goes, which is what L's smaller margin needs. */
  var QR_LEVEL = "L";
  var TEAM = { x: 14, y: 64, w: 182, lineY: 72 };
  var RULE = { x: 14, y: 77, w: 182, h: 17 };
  // Round blocks: two across, two down.
  var BLOCK = { w: 87, h: 84, xs: [14, 109], ys: [99, 189], band: 12, letters: 6, rowTop: 19, rowH: 6.4,
                boxW: 10, boxH: 5.2, boxCx: [26, 43, 60, 77], numX: 3 };
  var FOOT_Y = 277.5;
  // Design 1 (13 Nov) round bands, in its order: pink, black, yellow, cream. Only the drawn test photos of OLD sheets use it.
  var BANDS = [{ bg: "#FF1F8E", ink: "#0A0A0B" }, { bg: "#0A0A0B", ink: "#FFFFFF" }, { bg: "#FFD43B", ink: "#0A0A0B" }, { bg: "#F3F0EA", ink: "#0A0A0B" }];

  /* DESIGN 2 (INBOX 379, Dean 14 Nov: "please dont do whatever that design is"): the musical bingo paper cards V2 look. One
     strong rounded black frame round the header (title, the big PINK sheet number, the host's scan), BLACK round headers, soft
     grey tiles, white answer boxes, the venueplay logo in the footer lined up where the frame's corner curve ends. Pink is on
     the logo and the sheet number only. Design 1 is kept for reading: sheets already printed still read.
     frame = each round block's outline in mm (the reader lines a block up on it, so it differs by design). */
  var DESIGNS = { 1: { frame: 0.5 }, 2: { frame: 0.9, head: { x: 14, y: 15, w: 182, h: 45, fw: 1.2, rad: 4 }, rule: { x: 14, y: 65, w: 182, h: 27 } },
    /* DESIGN 3 (INBOX 384, Dean 14 Nov on design 2 against his first printout): the FIRST sheet's header back (the black band,
       "TRIVIA hosted by", the big number on a PINK block, no word "SHEET"), SMALLER squares to colour in, rows easy to follow (a
       faint line between rows and the question's number printed faintly inside each of its boxes), the PUB's own logo, and the
       same family as the musical bingo paper card. digit = the faint number's grey (the reader takes the row's own copy of it
       away, so it is never a mark). */
    3: { frame: 0.9, digit: "#CFCFD6", rowline: "#E2E2E6" } };

  /* HOW A TEAM MARKS A BOX (INBOX 379, Dean: "I dont like the idea of colouring"). The mark is printed on the sheet and sealed into
     its code (the layout letter below), so the phone reads every sheet the way that sheet asks to be marked.
       fill   colour the box in (design 1 and 2): a tick or a cross goes to the host
       tick   tick the box: ANY clear mark in one box is the answer (a tick, a line, a cross, a colour-in)
       small  a small square: one quick scribble fills it, read like a colour-in */
  var MARKS = {
    fill:  { w: 10, h: 5.2, say: "Colour in one box for each question.", one: "One answer per question: colour in the box or tick it.", two: "Two boxes coloured = no point." },
    tick:  { w: 10, h: 5.2, say: "Tick one box for each question.", one: "One answer per question: tick the box or colour it in.", two: "Two boxes ticked = no point." },
    small: { w: 5.2, h: 5.2, say: "Fill one small box for each question: one quick scribble.", one: "One answer per question: fill the small box or tick it.", two: "Two boxes marked = no point." }
  };
  /* The letter in the code: the layout (which rounds), the design and the mark, in ONE character the seal covers. The Worker has
     the same table (PT_LETTERS in venueplay-game.js); test-paper-trivia-photo.js checks the two agree. No I, L, O or U. */
  var LETTERS = {
    A: ["A", 1, "fill"], B: ["B", 1, "fill"], C: ["C", 1, "fill"], D: ["D", 1, "fill"],
    E: ["A", 2, "fill"], F: ["B", 2, "fill"], G: ["C", 2, "fill"], H: ["D", 2, "fill"],
    J: ["A", 2, "tick"], K: ["B", 2, "tick"], M: ["C", 2, "tick"], N: ["D", 2, "tick"],
    P: ["A", 2, "small"], Q: ["B", 2, "small"], R: ["C", 2, "small"], S: ["D", 2, "small"],
    T: ["A", 3, "fill"], V: ["B", 3, "fill"], W: ["C", 3, "fill"], X: ["D", 3, "fill"],
    Y: ["A", 3, "tick"], Z: ["B", 3, "tick"], "2": ["C", 3, "tick"], "3": ["D", 3, "tick"]
  };
  // design 3: colour in is a small square (one quick colour fills it); a tick keeps the wide box
  var MARKS3 = { fill: { w: 5.2, h: 5.2, say: "Colour in one square for each question.", one: "One answer per question: colour in the square or tick it.", two: "Two squares coloured = no point." },
                 tick: { w: 10, h: 5.2, say: "Tick one box for each question.", one: "One answer per question: tick the box or colour it in.", two: "Two boxes ticked = no point." } };
  /* INBOX 394 (Dean, 14 Nov): the pen the phone can read, said on the sheet itself. The reader does not depend on these words (light
     ink, crosses and ticks all still read), but the words make a better photo. */
  var PEN = "Use a dark pen, not pencil or a light or grey marker.";
  function boxOf(mark, design) { return (design === 3 ? MARKS3 : MARKS)[mark] || MARKS[mark] || MARKS.fill; }
  function sheetOf(letter) { var v = LETTERS[String(letter || "").toUpperCase()]; return v ? { layout: v[0], design: v[1], mark: v[2] } : null; }
  function letterFor(layout, design, mark) {
    for (var k in LETTERS) if (LETTERS[k][0] === layout && LETTERS[k][1] === (design || 2) && LETTERS[k][2] === (mark || "fill")) return k;
    return null;
  }
  function markOf(m) { return MARKS[m] ? m : "fill"; }

  var LAYOUTS = {
    A: { rounds: [1, 2, 3, 4], per: 10 },
    B: { rounds: [5, 6, 7, 8], per: 10 },
    C: { rounds: [1, 2], per: 20 },
    D: { rounds: [3, 4], per: 20 }
  };

  /* The four blocks of a layout: [{i, round, qFrom, qTo, x, y, band}] in reading order (top-left, top-right, bottom-left,
     bottom-right). For C and D a round takes a whole row of the page: questions 1 to 10 on the left, 11 to 20 on the right. */
  function blocks(layout) {
    var L = LAYOUTS[layout];
    if (!L) return [];
    var out = [];
    for (var i = 0; i < 4; i++) {
      var x = BLOCK.xs[i % 2], y = BLOCK.ys[i < 2 ? 0 : 1], round, qFrom;
      if (L.per === 10) { round = L.rounds[i]; qFrom = 1; }
      else { round = L.rounds[i < 2 ? 0 : 1]; qFrom = (i % 2) ? 11 : 1; }
      out.push({ i: i, round: round, qFrom: qFrom, qTo: qFrom + 9, x: x, y: y, band: BANDS[(round - 1) % 4] });
    }
    return out;
  }

  /* Every answer box of one round on a layout: [{q, opt (0..3), x, y, w, h}] in page mm (x, y = top-left of the box). */
  function boxes(layout, round, mark, design) {
    var out = [], M = boxOf(markOf(mark), design);
    blocks(layout).forEach(function (b) {
      if (b.round !== round) return;
      for (var r = 0; r < 10; r++) {
        var cy = b.y + BLOCK.rowTop + r * BLOCK.rowH + BLOCK.rowH / 2;
        for (var o = 0; o < 4; o++) {
          out.push({ q: b.qFrom + r, opt: o, block: b.i, row: r, x: b.x + BLOCK.boxCx[o] - M.w / 2, y: cy - M.h / 2, w: M.w, h: M.h });
        }
      }
    });
    return out;
  }
  function roundsOn(layout) { var L = LAYOUTS[layout]; return L ? L.rounds.slice() : []; }
  function perRound(layout) { var L = LAYOUTS[layout]; return L ? L.per : 0; }

  /* Which layouts a night needs: rounds x questions a round. null when paper cannot take it (more than 8 rounds of 10, more
     than 4 rounds of 11 to 20, more than 20 questions in a round). */
  function layoutsFor(rounds, perQ) {
    rounds = rounds | 0; perQ = perQ | 0;
    if (rounds < 1 || perQ < 1) return null;
    if (perQ <= 10) return rounds <= 4 ? ["A"] : (rounds <= 8 ? ["A", "B"] : null);
    if (perQ <= 20) return rounds <= 2 ? ["C"] : (rounds <= 4 ? ["C", "D"] : null);
    return null;
  }
  // The layout a round of the night is on, for the night's rounds x questions.
  function layoutOfRound(round, perQ) {
    if (perQ <= 10) return round <= 4 ? "A" : (round <= 8 ? "B" : null);
    if (perQ <= 20) return round <= 2 ? "C" : (round <= 4 ? "D" : null);
    return null;
  }

  /* Where the reader tells which way up a photo is: a strip along the bottom of the top two round headers, under their words.
     It is dark on every design (design 1: pink and black, or yellow; design 2: black) and, turned upside down, it lands in the
     white gap between the two rows of blocks. */
  var ORIENT = { y0: BLOCK.ys[0] + BLOCK.band - 1.7, y1: BLOCK.ys[0] + BLOCK.band - 0.9, inset: 3 };

  function pad(n) { n = n | 0; return n < 10 ? "0" + n : String(n); }
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function mm(v) { return (Math.round(v * 100) / 100) + "mm"; }
  function abs(x, y, w, h) { return "position:absolute;left:" + mm(x) + ";top:" + mm(y) + (w != null ? ";width:" + mm(w) : "") + (h != null ? ";height:" + mm(h) : ""); }

  var FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Hanken+Grotesk:wght@600;700;800&family=Manrope:wght@500;600;700;800&display=swap">';
  var D2 = DESIGNS[2];
  var CSS =
    "@page{size:210mm 297mm;margin:0}" +
    ".pts{position:relative;width:210mm;height:297mm;overflow:hidden;background:#fff;color:#0A0A0B;font-family:Manrope,Arial,sans-serif;break-after:page;page-break-after:always}" +
    ".pts:last-child{break-after:auto;page-break-after:auto}" +
    ".pts,.pts *{box-sizing:border-box}" +
    ".pts .fid{background:#000}" +
    // the header: one strong rounded frame, three cells (like the paper cards V2 header)
    ".pts .hd{border:" + D2.head.fw + "mm solid #0A0A0B;border-radius:" + D2.head.rad + "mm;background:#fff}" +
    ".pts .hdv{background:#0A0A0B}" +
    ".pts .hdq{background:#F3F3F5;border-radius:0 " + (D2.head.rad - D2.head.fw) + "mm " + (D2.head.rad - D2.head.fw) + "mm 0}" +
    ".pts .hdl{padding:3.8mm 5mm 4.4mm;display:flex;flex-direction:column;justify-content:space-between}" +
    ".pts .k{font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:700;color:#55555E;font-size:10.5pt;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".pts .k b{color:#0A0A0B;font-weight:800}" +
    ".pts .tt{font-family:Anton,Impact,sans-serif;font-size:40pt;line-height:.95;letter-spacing:.005em;margin-top:1.4mm;text-transform:uppercase}" +
    ".pts .team{display:flex;align-items:flex-end;gap:2.5mm;font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:800;font-size:11pt}" +
    ".pts .team span{flex:1;border-bottom:.35mm solid #0A0A0B;height:5mm}" +
    ".pts .num{display:flex;flex-direction:column;align-items:center;justify-content:center}" +
    ".pts .num .n{font-family:Anton,Impact,sans-serif;font-size:66pt;line-height:.9;color:#FF1F8E}" +
    ".pts .num .n.s{font-size:48pt}" +
    ".pts .num .rs{font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:700;color:#55555E;font-size:8pt;margin-top:2mm;white-space:nowrap}" +
    ".pts .qrw{background:#fff}" +
    ".pts .qr svg{display:block;width:100%;height:100%}" +
    ".pts .code{font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:800;font-size:7.5pt;color:#0A0A0B;text-align:center}" +
    // how to mark: a framed strip with the example in its own soft cell
    ".pts .rule{border:" + DESIGNS[2].frame + "mm solid #0A0A0B;border-radius:3mm;display:flex;overflow:hidden}" +
    ".pts .rule .say{flex:1;display:flex;align-items:center;padding:0 5mm;font-size:10pt;line-height:1.35;font-weight:600}" +
    ".pts .rule b{font-weight:800}" +
    ".pts .rule .like{width:46mm;border-left:" + DESIGNS[2].frame + "mm solid #0A0A0B;background:#F3F3F5;display:flex;align-items:center;justify-content:center;gap:3mm;font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:800;font-size:9.5pt;white-space:nowrap}" +
    ".pts .rule .like svg{display:block}" +
    // the round blocks: black header, soft number tiles, white boxes
    ".pts .blk{border:" + DESIGNS[2].frame + "mm solid #0A0A0B;border-radius:3mm}" +
    ".pts .band{background:#0A0A0B;color:#fff;border-radius:3mm 3mm 0 0;display:flex;align-items:center;justify-content:space-between;padding:0 4.5mm}" +
    ".pts .band .r{font-family:Anton,Impact,sans-serif;font-size:21pt;line-height:1}" +
    ".pts .band .q{font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:700;font-size:9pt}" +
    ".pts .let{font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:800;font-size:9.5pt;text-align:center}" +
    ".pts .tile{background:#ECECEF;border-radius:.7mm;font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:800;font-size:11pt;line-height:1;display:flex;align-items:center;justify-content:center}" +
    ".pts .bx{border:.45mm solid #0A0A0B;border-radius:.9mm;background:#fff}" +
    ".pts .ft{display:flex;align-items:center;justify-content:space-between;font-size:8.5pt;font-weight:600;color:#55555E}" +
    ".pts .ft b{color:#0A0A0B}" +
    ".pts .ft img{height:4.6mm;display:block}";

  // The example mark in the "Like this" cell, drawn at the real box size.
  function likeSvg(mark, design) {
    var M = boxOf(mark, design), w = M.w, h = M.h, out = '<svg width="' + mm(w + 2) + '" height="' + mm(h + 2) + '" viewBox="-1 -1 ' + (w + 2) + ' ' + (h + 2) + '">' +
      '<rect x=".225" y=".225" width="' + (w - .45) + '" height="' + (h - .45) + '" rx=".9" fill="#fff" stroke="#0A0A0B" stroke-width=".45"/>';
    if (mark === "tick") out += '<path d="M' + (w * .24) + ' ' + (h * .55) + ' L' + (w * .42) + ' ' + (h * .86) + ' L' + (w * .8) + ' ' + (h * .1) + '" fill="none" stroke="#2A2A30" stroke-width=".7" stroke-linecap="round" stroke-linejoin="round"/>';
    else if (mark === "small" || M.w < 6) out += '<path d="M1 1.3 L4.2 1.1 L1 2.4 L4.3 2.3 L1 3.5 L4.2 3.4 L1.1 4.3 L4 4.2" fill="none" stroke="#2A2A30" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round"/>';
    else out += '<rect x=".9" y=".9" width="' + (w - 1.8) + '" height="' + (h - 1.8) + '" rx=".4" fill="#2A2A30"/>';
    return out + '</svg>';
  }

  /* DESIGN 3 (INBOX 384): the page. The header is the shared paper header (/app/vp-paper-style.js, VPPaperStyle.head: the black
     band, the title, the number big on a PINK block, no word "Sheet"), the same one the musical bingo paper card wears; the QR sits
     in its own white box beside it (where the phone reads it, unchanged since 13 Nov). The pub's own logo goes in the shared
     shape-proof logo box at the foot (square, tall, wide or none: the venue's name in type), venueplay small on the right, both
     lined up where the frame's corner curve ends, like the card. s.logo = {url, w, h} from VPPaperStyle.prepLogo, or null. */
  /* ONE ANSWER PER QUESTION, SAID FIRST AND IN BOLD (Dean, 17 Dec 2026): on every printed sheet, A to D, the first line of the
     "how to mark" strip near the top. The same rule the reader keeps (two marked = no point). */
  function oneLine(mark, design) {
    var M = boxOf(mark, design), sq = M.w < 6 ? "square" : "box";
    return (mark === "tick" ? "Tick ONE " + sq : "Colour in ONE " + sq) + " per question. " + M.two;
  }

  /* TONIGHT'S SHAPE ON THE SHEET (Dean, 17 Dec 2026: "Print answer sheets can be reusable, however it needs to reflect the
     questions and the rounds"). t = {rounds, per}: the venue's rounds a night and questions a round. Nothing about the night
     (no date, no venue code) goes on the sheet, so a stack stays good for every night of the same shape. A round the night does
     not play keeps its black header and frame (the reader finds which way up a photo is from the top two headers, and lines each
     block up on its frame) but says "Not played tonight" and has no boxes to mark. A played round's header says its real
     question numbers ("Questions 1 to 7"); its rows past the round's length keep their boxes exactly where the reader looks
     (Dean's design: those rows are simply not used) and lose their number, so nothing invites an answer there.
     Returns null when no shape was given (the sheet as it always was). */
  function tonightOf(t) {
    if (!t) return null;
    var r = parseInt(t.rounds, 10), q = parseInt(t.per, 10);
    return (r >= 1 && q >= 1) ? { rounds: r, per: q } : null;
  }
  // One block on tonight's sheet: {played, from, to} (to < from when the block holds none of the round's questions).
  function blockTonight(b, t) {
    if (!t) return { played: true, from: b.qFrom, to: b.qTo };
    return { played: b.round <= t.rounds, from: b.qFrom, to: Math.min(b.qTo, t.per) };
  }
  // The rounds a layout plays tonight: [first, last], or null when it plays none of them.
  function roundsTonight(layout, t) {
    var rs = roundsOn(layout);
    if (!rs.length) return null;
    if (!t) return [rs[0], rs[rs.length - 1]];
    var last = Math.min(rs[rs.length - 1], t.rounds);
    return last >= rs[0] ? [rs[0], last] : null;
  }
  function qWords(from, to) { return from === to ? "Question " + from : "Questions " + from + " to " + to; }

  var CSS3 =
    ".pts .h3{position:absolute;overflow:hidden;border-radius:3.2mm}" +
    ".pts .h3 .vpp-head{height:100%}" +
    ".pts .h3 .vpp-hl{display:flex;flex-direction:column;justify-content:center;padding:4mm 6mm}" +
    ".pts .q3{background:#fff;border:.6mm solid #0A0A0B;border-left:0;border-radius:0 3.2mm 3.2mm 0}" +
    ".pts .rule3{border:.5mm solid #0A0A0B;border-radius:2.4mm;display:flex;align-items:center;gap:4mm;padding:0 4mm;font-size:8.5pt;line-height:1.27;font-weight:600}" +
    ".pts .rule3 b{font-weight:800}" +
    ".pts .rl3{border-top:.25mm solid " + DESIGNS[3].rowline + "}" +
    ".pts .dg{display:flex;align-items:center;justify-content:center;font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:800;font-size:8pt;line-height:1;color:" + DESIGNS[3].digit + "}" +
    ".pts .rule3 .like{display:flex;align-items:center;gap:2.5mm;font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:800;font-size:9pt;white-space:nowrap}" +
    ".pts .ft3{display:flex;align-items:center;justify-content:space-between;gap:6mm}" +
    ".pts .ft3 .vp{width:25mm;display:block}" +
    ".pts .one3{display:block;font-size:9.5pt;line-height:1.15;margin-bottom:.5mm}" +
    ".pts .np3{display:flex;align-items:center;justify-content:center;text-align:center;font-family:'Hanken Grotesk',Arial,sans-serif;font-weight:800;font-size:13pt;color:#8A8A95}" +
    ".pts .band .q.np{color:#B8B8C0}";
  function page3(s, info) {
    var PS = root.VPPaperStyle, o = s.origin || "", no = pad(s.no), mark = markOf(s.mark || info.mark), M = boxOf(mark, 3), T = tonightOf(s.tonight), rs = roundsTonight(s.layout, T) || roundsOn(s.layout);
    var kick = s.host ? "Hosted by " + s.host : (s.venue ? "At " + s.venue : "");
    var h = '<div class="pts" data-sheet="' + esc(no) + '" data-layout="' + esc(s.layout) + '" data-mark="' + mark + '" data-design="3">';
    FIDS.forEach(function (f) { h += '<div class="fid" data-fid="' + f.k + '" style="' + abs(f.x, f.y, FID, FID) + '"></div>'; });
    h += '<div class="h3" style="' + abs(HEAD.x, HEAD.y, HEAD.qrBoxX - HEAD.x, HEAD.h) + ';border-radius:3.2mm 0 0 3.2mm">' +
      (PS ? PS.head({ kicker: kick, title: "Trivia", titlePt: 50, num: no, numPt: no.length > 2 ? 46 : 62, numW: HEAD.numW, sub: rs[0] === rs[rs.length - 1] ? "Round " + rs[0] : "Rounds " + rs[0] + " to " + rs[rs.length - 1] }) : '') + '</div>';
    h += '<div class="q3" style="' + abs(HEAD.qrBoxX, HEAD.y, HEAD.x + HEAD.w - HEAD.qrBoxX, HEAD.h) + '"></div>';
    h += '<div class="qr" data-qr="1" style="' + abs(HEAD.qr.x, HEAD.qr.y, HEAD.qr.s, HEAD.qr.s) + '">' + (s.qrSvg || '') + '</div>';
    h += '<div class="code" style="' + abs(HEAD.qrBoxX, HEAD.qr.y + HEAD.qr.s + 2.2, HEAD.x + HEAD.w - HEAD.qrBoxX) + '">Host scan</div>';
    h += '<div class="team" style="' + abs(TEAM.x, TEAM.y, TEAM.w, TEAM.lineY - TEAM.y) + '">Team name <span></span></div>';
    // s.typed: a night the host marks by hand and types the scores (photo marking off): the sheet goes to the host each round
    var keep = s.typed ? "Give it to the host after each round; you get it back for the next." : "Keep this sheet all night; the host photographs it after each round. The photo stays on their phone.";
    h += '<div class="rule3" style="' + abs(RULE.x, RULE.y, RULE.w, RULE.h) + '"><div style="flex:1"><b class="one3" data-one="1">' + esc(oneLine(mark, 3)) + '</b><b>' + PEN + '</b> <b>' + M.one + '</b> Your first answer counts: no rubbing out, no changes. ' +
      keep + '</div><div class="like">Like this ' + likeSvg(mark, 3) + '</div></div>';
    blocks(s.layout).forEach(function (b) {
      var bt = blockTonight(b, T);
      if (!bt.played) {
        // a round tonight does not play: the header and the frame stay (the reader's), nothing to mark inside
        h += '<div class="band" data-round="' + b.round + '" data-played="0" style="' + abs(b.x, b.y, BLOCK.w, BLOCK.band) + '"><span class="r">ROUND ' + b.round + '</span><span class="q np">Not played tonight</span></div>';
        h += '<div class="blk" style="' + abs(b.x, b.y, BLOCK.w, BLOCK.h) + '"></div>';
        h += '<div class="np3" style="' + abs(b.x + 4, b.y + BLOCK.band + 4, BLOCK.w - 8, BLOCK.h - BLOCK.band - 8) + '">Not played tonight</div>';
        return;
      }
      h += '<div class="band" data-round="' + b.round + '" data-played="1" style="' + abs(b.x, b.y, BLOCK.w, BLOCK.band) + '"><span class="r">ROUND ' + b.round + '</span><span class="q">' +
        (bt.to >= bt.from ? qWords(bt.from, bt.to) : "Not used tonight") + '</span></div>';
      h += '<div class="blk" style="' + abs(b.x, b.y, BLOCK.w, BLOCK.h) + '"></div>';
      for (var o2 = 0; o2 < 4; o2++) h += '<div class="let" style="' + abs(b.x + BLOCK.boxCx[o2] - 5, b.y + BLOCK.band + 1, 10, BLOCK.letters - 1) + '">' + "ABCD".charAt(o2) + '</div>';
      for (var r = 0; r < 10; r++) {
        var ry = b.y + BLOCK.rowTop + r * BLOCK.rowH, cy = ry + BLOCK.rowH / 2, q = b.qFrom + r;
        if (r > 0) h += '<div class="rl3" style="' + abs(b.x + 2.5, ry, BLOCK.w - 5, 0) + '"></div>';   // the faint line between rows
        h += '<div class="tile" data-q="' + (q <= bt.to ? q : "") + '" style="' + abs(b.x + DESIGNS[3].frame + 2.4, cy - 2.6, 11.5, 5.2) + (q <= bt.to ? '' : ';background:none') + '">' + (q <= bt.to ? q : '') + '</div>';
        for (var o3 = 0; o3 < 4; o3++) {
          var cx = b.x + BLOCK.boxCx[o3];
          // the question's number, faint, in each of its boxes (the reader takes the row's own copy away: never a mark)
          h += '<div class="bx dg" style="' + abs(cx - M.w / 2, cy - M.h / 2, M.w, M.h) + (q >= 10 && M.w < 6 ? ';font-size:6pt;letter-spacing:-.04em' : '') + '">' + q + '</div>';
        }
      }
    });
    var LB = { w: 42, h: 11 };
    h += '<div class="ft3" style="' + abs(14 + 3.2, 275, 182 - 6.4, LB.h) + '">' + (PS ? PS.logoBox(s.logo || null, s.venue || '', LB) : '<div></div>') +
      '<img class="vp" src="' + o + '/brand/venueplay-horizontal-on-light.svg" alt="venueplay"></div>';
    return h + '</div>';
  }

  /* The printed page for one sheet. s = {no, layout, code (the QR text), qrSvg (svg string), host, venue, origin, logo}. The design
     and the mark come from the code's letter (sheetOf); design 3 unless the letter says 2. */
  function pageHtml(s) {
    var lt0 = (String(s.code || "").replace(/^.*\/C\//i, "").charAt(8) || "").toUpperCase(), info0 = sheetOf(lt0);
    if (!info0 || info0.design !== 2) return page3(s, info0 || { layout: s.layout, design: 3, mark: "fill" });
    var o = s.origin || "";
    var no = pad(s.no);
    var lt = lt0, info = info0;
    var mark = markOf(s.mark || info.mark), M = MARKS[mark], HD = D2.head, fw = HD.fw;
    var who = s.host ? 'Trivia hosted by <b>' + esc(s.host) + '</b>' : (s.venue ? 'Trivia at <b>' + esc(s.venue) + '</b>' : "Trivia");
    var rs = roundsOn(s.layout);
    var h = '<div class="pts" data-sheet="' + esc(no) + '" data-layout="' + esc(s.layout) + '" data-mark="' + mark + '">';
    FIDS.forEach(function (f) { h += '<div class="fid" data-fid="' + f.k + '" style="' + abs(f.x, f.y, FID, FID) + '"></div>'; });
    // the header frame: who and the team name | the big pink number | the host's scan
    var iy = HD.y + fw, ih = HD.h - 2 * fw;
    h += '<div class="hd" style="' + abs(HD.x, HD.y, HD.w, HD.h) + '"></div>';
    h += '<div class="hdq" style="' + abs(HEAD.qrBoxX, iy, HD.x + HD.w - fw - HEAD.qrBoxX, ih) + '"></div>';
    h += '<div class="hdv" style="' + abs(HEAD.numX - fw / 2, iy, fw, ih) + '"></div><div class="hdv" style="' + abs(HEAD.qrBoxX - fw / 2, iy, fw, ih) + '"></div>';
    h += '<div class="hdl" style="' + abs(HD.x + fw, iy, HEAD.numX - fw / 2 - HD.x - fw, ih) + '"><div class="k">' + who + '</div><div class="tt">Answer sheet</div>' +
      '<div class="team">Team name <span></span></div></div>';
    h += '<div class="num" style="' + abs(HEAD.numX + fw / 2, iy, HEAD.qrBoxX - HEAD.numX - fw, ih) + '"><div class="n' + (no.length > 2 ? ' s' : '') + '">' + esc(no) + '</div>' +
      '<div class="rs">Rounds ' + rs[0] + ' to ' + rs[rs.length - 1] + '</div></div>';
    h += '<div class="qrw" style="' + abs(HEAD.qr.x - 1.4, iy + 0.1, HEAD.qr.s + 2.8, HEAD.qr.y + HEAD.qr.s + 1.4 - iy - 0.1) + '"></div>';
    h += '<div class="qr" data-qr="1" style="' + abs(HEAD.qr.x, HEAD.qr.y, HEAD.qr.s, HEAD.qr.s) + '">' + (s.qrSvg || '') + '</div>';
    h += '<div class="code" style="' + abs(HEAD.qrBoxX, HEAD.qr.y + HEAD.qr.s + 2.6, HD.x + HD.w - fw - HEAD.qrBoxX) + '">Host scan</div>';
    // how to mark
    var R2 = D2.rule;
    h += '<div class="rule" style="' + abs(R2.x, R2.y, R2.w, R2.h) + '"><div class="say"><div><b>' + PEN + '</b> <b>' + M.one + '</b> Your first answer counts: no rubbing out, no changes. ' +
      '<b>' + M.two + '</b> Keep this sheet all night; the host photographs it after each round. The photo stays on their phone.</div></div><div class="like">Like this ' + likeSvg(mark) + '</div></div>';
    // the round blocks
    var F2 = DESIGNS[2].frame;
    blocks(s.layout).forEach(function (b) {
      h += '<div class="band" style="' + abs(b.x, b.y, BLOCK.w, BLOCK.band) + '"><span class="r">ROUND ' + b.round + '</span><span class="q">Questions ' + b.qFrom + ' to ' + b.qTo + '</span></div>';
      h += '<div class="blk" style="' + abs(b.x, b.y, BLOCK.w, BLOCK.h) + '"></div>';
      for (var o2 = 0; o2 < 4; o2++) {
        h += '<div class="let" style="' + abs(b.x + BLOCK.boxCx[o2] - 5, b.y + BLOCK.band + 1, 10, BLOCK.letters - 1) + '">' + "ABCD".charAt(o2) + '</div>';
      }
      for (var r = 0; r < 10; r++) {
        var ry = b.y + BLOCK.rowTop + r * BLOCK.rowH, cy = ry + BLOCK.rowH / 2;
        h += '<div class="tile" style="' + abs(b.x + F2 + 2.4, cy - 2.6, 11.5, 5.2) + '">' + (b.qFrom + r) + '</div>';
        for (var o3 = 0; o3 < 4; o3++) {
          var cx = b.x + BLOCK.boxCx[o3];
          h += '<div class="bx" style="' + abs(cx - M.w / 2, cy - M.h / 2, M.w, M.h) + '"></div>';
        }
      }
    });
    h += '<div class="ft" style="' + abs(14 + 4, FOOT_Y, 182 - 8, 5) + '"><div><b>Sheet ' + esc(no) + '</b>, rounds ' + rs[0] + ' to ' + rs[rs.length - 1] + '. Only marked boxes are read.</div>' +
      '<img src="' + o + '/brand/venueplay-horizontal-on-light.svg" alt="venueplay"></div>';
    return h + '</div>';
  }

  var api = {
    PAGE: PAGE, FID: FID, FIDS: FIDS, HEAD: HEAD, ORIENT: ORIENT, TEAM: TEAM, RULE: RULE, BLOCK: BLOCK, BANDS: BANDS, LAYOUTS: LAYOUTS,
    DESIGNS: DESIGNS, MARKS: MARKS, MARKS3: MARKS3, boxOf: boxOf, LETTERS: LETTERS, sheetOf: sheetOf, letterFor: letterFor, markOf: markOf,
    fidCentres: fidCentres, blocks: blocks, boxes: boxes, roundsOn: roundsOn, perRound: perRound, layoutsFor: layoutsFor, layoutOfRound: layoutOfRound,
    pageHtml: pageHtml, oneLine: oneLine, tonightOf: tonightOf, blockTonight: blockTonight, roundsTonight: roundsTonight, QR_LEVEL: QR_LEVEL, CSS: CSS + CSS3, FONTS: FONTS, pad: pad
  };
  root.VPPaperSheet = api;
})(typeof window !== "undefined" ? window : this);
