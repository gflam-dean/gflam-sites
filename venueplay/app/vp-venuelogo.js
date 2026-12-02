/* vp-venuelogo.js -- HOW BIG A VENUE'S LOGO IS DRAWN, IN ONE PLACE.

   Dean, 21 Oct 2026: "their logo on their normal games seems to be a bit small so I think we
   should be able to make it a bit bigger if it's a square rather than a rectangle".

   THE FAULT. Every screen drew the logo in one fixed box: 120 x 56 pixels on the TV, 30 pixels
   tall on the phone. A box that shape is sized for a WIDE logo, so a square or round crest (Tugun
   Bowls Club's, Deepwater's) hit the height first and came out 56 x 56 on a 1920 television, under
   3% of the screen's width, while a wordmark of the same venue got 120 x 30. Same venue, same
   corner, half the ink.

   THE RULE. A logo is given the same AREA whatever its shape, then held inside a few limits:
     - equal area: width = sqrt(area x ratio), height = sqrt(area / ratio), so a square logo is
       square and a 4:1 wordmark is long and short, and the two weigh about the same on screen
     - a ceiling on the height, so a tall logo cannot run down the side of the wall
     - a ceiling on the width, so a very wide one cannot reach the middle of the screen
     - a floor on the height, so a very wide one still has letters big enough to read (unless
       the width ceiling forbids it)
   The TV sizes are fractions of the screen, so a 1280 Fire Stick and a 1920 telly look the same;
   the phone sizes are pixels, because a phone header is pixels.

   NOTHING ELSE MOVES FOR IT. The TV logo is a data-fit-avoid keep-out, and /app/vp-fit.js moves
   and scales the wall out from under it, so a bigger logo can never sit on a called number, the
   join code or the question. After a logo is sized, VP_FIT() is asked to re-measure straight away
   rather than on its next 1.5 second tick.

   USED BY: tv.html (bingo, and the TV between games) and app/trivia, musical, raffle and members
   screen.html, each of which makes its own fixed <img id="venueLogo"> in the top-left corner and
   then calls VPVenueLogo.fit(el, "tv"); and play.html, app/trivia/play.html and app/musical/
   play.html, which call VPVenueLogo.fit(img, "phone") on the logo in their header. The box those
   pages give the logo before this runs (120 x 56 on the TV, 30 tall on the phone) is only what
   shows if this file never arrives. tools/test-tv-logo-mark.js runs box() and every page's
   painter against this file; tools/venue-logo-in-chrome.test.py measures the painted logo
   against the wall in a real browser. */
(function (w, d) {
  "use strict";

  /* The limits. TV numbers are fractions of the screen's width (W) and height (H). */
  var TV = {
    side: 0.07,      /* a square logo is 7% of the screen wide: 134px on a 1920 TV (it was 56) */
    maxW: 0.15,      /* a wordmark stops at 15% of the width: 288px at 1920 */
    maxH: 0.13,      /* nothing taller than 13% of the height: 140px at 1080 */
    minH: 0.035,     /* a wordmark is at least 3.5% of the height tall (38px at 1080) */
    inset: 0.012,    /* down from the top: 23px at 1920, never under 14px */
    edge: 0.012      /* in from the left edge: 1.2% of the width (23px at 1920), and the venueplay mark is right:1.2cqw top right */
  };
  var PHONE = { side: 56, maxW: 170, maxWvw: 0.5, maxH: 60, minH: 28 };   /* a square logo 56px (it was 30); a 4:1 wordmark 112 x 28 */

  /* Pure arithmetic: the box a logo of natural size nw x nh is drawn in, for limits L
     ({side, maxW, maxH, minH} in pixels). No natural size yet (the picture has not arrived) is
     treated as 2:1, the middle of the shapes venues actually upload. */
  function box(nw, nh, L) {
    var r = (nw > 0 && nh > 0) ? nw / nh : 2;
    var area = L.side * L.side;
    var bw = Math.sqrt(area * r), bh = Math.sqrt(area / r);
    if (bh > L.maxH) { bh = L.maxH; bw = bh * r; }
    if (bw > L.maxW) { bw = L.maxW; bh = bw / r; }
    if (bh < L.minH) { bh = Math.min(L.minH, L.maxW / r); bw = bh * r; }
    return { w: Math.round(bw), h: Math.round(bh) };
  }

  /* The limits, in pixels, for a screen of W x H (kind "tv") or a phone W wide (kind "phone"). */
  /* THE TV'S SAFE BOX (Dean via main, INBOX 321.2, 12 Nov 2026: a 5% title-safe margin on every TV screen, because
     his Kogan TV crops the edges). A TV page that loads /app/vp-tvsafe.css draws its wall in the middle 90% of the
     window, so the logo is sized and placed against THAT box: 7% of the safe width, and the safe box's own corner
     plus the same 1.2% in as the venueplay mark (which sits right:1.2cqw inside the box). 0 with no sheet: the
     window, as before. tools/TV-SAFE-AREA-DECISION.md */
  function safeShare() {
    try { return (d && d.querySelector && d.querySelector('link[href*="vp-tvsafe.css"]')) ? 0.05 : 0; } catch (e) { return 0; }
  }
  function limits(kind, W, H, safe) {
    if (kind === "phone") {
      return { side: PHONE.side, maxH: PHONE.maxH, minH: PHONE.minH,
               maxW: Math.min(PHONE.maxW, Math.round((W || 390) * PHONE.maxWvw)) };
    }
    W = W || 1920; H = H || 1080;
    var ox = (safe || 0) * W, oy = (safe || 0) * H;   /* the safe box: W x H less 5% each side when safe is 0.05 */
    W = W - 2 * ox; H = H - 2 * oy;
    return { side: TV.side * W, maxW: TV.maxW * W, maxH: TV.maxH * H, minH: TV.minH * H,
             inset: oy + Math.max(14, Math.round(TV.inset * W)), insetX: ox + TV.edge * W };
  }

  function size(img, kind) {
    var W = w.innerWidth || (d.documentElement && d.documentElement.clientWidth) || 0;
    var H = w.innerHeight || (d.documentElement && d.documentElement.clientHeight) || 0;
    var L = limits(kind, W, H, kind === "phone" ? 0 : safeShare());
    var b = box(img.naturalWidth || 0, img.naturalHeight || 0, L);
    var s = img.style;
    s.width = b.w + "px"; s.height = b.h + "px";
    s.maxWidth = b.w + "px"; s.maxHeight = b.h + "px";
    s.objectFit = "contain";
    if (kind !== "phone") { s.top = L.inset + "px"; s.left = L.insetX + "px"; }   /* the same distance in as the venueplay mark (12 Nov 2026) */
    try { if (w.VP_FIT) w.VP_FIT(); } catch (e) {}
    sized(img);
    return b;
  }

  /* TRUE COLOURS, AND A BACKING ONLY WHEN THE LOGO WOULD VANISH (Dean, 21 Oct 2026: the logo "shows
     stark bright white"). Nothing here or on any screen filters, brightens, inverts or swaps a venue's
     logo: the only filter on the TV mark is a soft drop shadow, and Tugun's and Deepwater's own files ARE
     white artwork on a see-through background, so white is their true colour. What a dark screen cannot
     show is the opposite case, a black or navy logo on see-through, which disappears into the wall. So:
     read how light the logo's visible pixels are, and only if it is dark give it a pale plate behind.

     lightness(rgba) is the arithmetic, on a flat RGBA array: the average lightness (0 black, 1 white) of
     the pixels that are actually painted (alpha over a quarter), or null when nothing is. */
  function lightness(rgba) {
    var sum = 0, n = 0;
    for (var i = 0; i + 3 < rgba.length; i += 4) {
      var a = rgba[i + 3] / 255;
      if (a < 0.25) continue;
      sum += a * (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255; n += a;
    }
    return n ? sum / n : null;
  }
  var DARK = 0.18;   /* black, navy and charcoal get a plate; pure red (0.21) and every mid colour do not */

  /* Read the logo's pixels from a SEPARATE copy of the picture, asked for with CORS. The one on screen
     is never touched: a storage server that does not answer CORS just means no reading (cb gets null),
     and the logo shows exactly as before. readTone is also what the printed signs use
     (venueplay/signage.html), where the danger is the other way round: a WHITE logo on white paper. */
  function readTone(src, cb) {
    try {
      var probe = new w.Image();
      probe.crossOrigin = "anonymous";
      probe.onload = function () {
        var L = null, S = null;
        try {
          var c = d.createElement("canvas"); c.width = 48; c.height = 48;
          var x = c.getContext("2d"); x.drawImage(probe, 0, 0, 48, 48);
          var px = x.getImageData(0, 0, 48, 48).data;
          L = lightness(px); S = lightShare(px);
        } catch (e) { L = null; S = null; }
        cb(L, S);
      };
      probe.onerror = function () { cb(null, null); };
      probe.src = src;
    } catch (e) { cb(null, null); }
  }
  /* ON WHITE PAPER the question is not the average but how much of the ink is (near) white: Tugun's
     crest is white ribbons with black lettering, and the ribbons are what vanish. lightShare(rgba) is the
     share of the painted pixels that are lighter than 0.85, or null when nothing is painted. Measured
     22 Oct 2026: Deepwater's white recolour 1.0, Tugun's crest 0.83, a pure yellow 1.0; gold (0.78
     lightness) 0, red, navy, grey and black 0. Over LIGHT, the printed sign puts the logo on a dark plate. */
  function lightShare(rgba) {
    var light = 0, n = 0;
    for (var i = 0; i + 3 < rgba.length; i += 4) {
      var a = rgba[i + 3] / 255;
      if (a < 0.25) continue;
      if ((0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255 > 0.85) light += a;
      n += a;
    }
    return n ? light / n : null;
  }
  var LIGHT = 0.5;

  /* THE PRINTED SIGNS' ONE RULE FOR SHAPE (Dean, 23 Oct 2026: "as long as there's a system for when it
     does that"). A logo whose TRIMMED width is at least BAND_RATIO times its height is a wordmark: on the
     Column sign it moves from the right-hand column to a band across the top, and a venue that has not
     chosen a design gets the Top band sign. Narrower than that it is a badge, crest or stacked logo and
     stays in the column. One number, used by every sheet (poster, cards, tents) and by the default. */
  var BAND_RATIO = 2.2;
  function isWide(ratio) { return ratio >= BAND_RATIO; }

  /* THIN (skills review, 23 Oct 2026): a white script like Henley SLSC's nearly vanishes on the black column of
     a printed sign. inkCover(rgba, w, l, t, r, b) is the share of the trimmed box that is inked (alpha summed over
     the box, 0 to 1). Measured on the test set: Henley's script 0.16; Cascade 0.20, Deepwater 0.21, Chatswood
     0.21, Civic 0.25 (all white, all read fine); Tugun's crest 0.48; a solid badge 1.0. A LIGHT logo under THIN
     is thin: the sign gives it a charcoal card and the width of its panel. Never recoloured. */
  var THIN = 0.18;
  function inkCover(rgba, w, l, t, r, b) {
    var ink = 0, i, j;
    if (r < l || b < t) return 0;
    for (j = t; j <= b; j++) for (i = l; i <= r; i++) ink += rgba[(j * w + i) * 4 + 3];
    return ink / 255 / ((r - l + 1) * (b - t + 1));
  }
  function isThin(light, cover) { return !!light && cover < THIN; }

  /* analyse(src, cb): everything a printed sign needs to know about a logo, from ONE CORS read.
       ratio    width / height after see-through edges are trimmed (null if unreadable)
       trimmed  a PNG data URL of the logo without its see-through margin, so its size on the sign is
                the size of its ink, not of the canvas it was uploaded on (null if unreadable)
       boxed    the logo brings its own solid background (all four corners opaque): it is shown as a
                rounded card, never given a plate
       light    over half its ink is near white: it would vanish on white paper
       dark     its ink is dark (black, navy, charcoal): it would vanish on a black ground
     A logo that cannot be read (no CORS) gives cb(null) and is printed exactly as uploaded. */
  function analyse(src, cb) {
    try {
      var probe = new w.Image();
      probe.crossOrigin = "anonymous";
      probe.onload = function () {
        var out = null;
        try {
          var W = probe.naturalWidth, H = probe.naturalHeight, k = Math.min(1, 1000 / Math.max(W, H));
          var cw = Math.max(1, Math.round(W * k)), ch = Math.max(1, Math.round(H * k));
          var c = d.createElement("canvas"); c.width = cw; c.height = ch;
          var x = c.getContext("2d"); x.drawImage(probe, 0, 0, cw, ch);
          var px = x.getImageData(0, 0, cw, ch).data;
          var A = function (i, j) { return px[(j * cw + i) * 4 + 3]; };
          var l = cw, t = ch, r = -1, b = -1, i, j;
          for (j = 0; j < ch; j++) for (i = 0; i < cw; i++) {
              if (px[(j * cw + i) * 4 + 3] > 25) { if (i < l) l = i; if (i > r) r = i; if (j < t) t = j; if (j > b) b = j; }
          }
          /* boxed: solid just inside all four corners of its ink (6% in, so a card with rounded corners
             counts and a round crest, whose corners are see-through, does not) */
          var ix = Math.round((r - l) * 0.06), iy = Math.round((b - t) * 0.06);
          var boxed = r > l && b > t && A(l + ix, t + iy) > 200 && A(r - ix, t + iy) > 200 && A(l + ix, b - iy) > 200 && A(r - ix, b - iy) > 200;
          if (r >= l && b >= t) {
            var tw = r - l + 1, th = b - t + 1, tc = d.createElement("canvas"); tc.width = tw; tc.height = th;
            tc.getContext("2d").drawImage(c, l, t, tw, th, 0, 0, tw, th);
            var L = lightness(px), S = lightShare(px), cover = inkCover(px, cw, l, t, r, b);
            /* boxed: judge the INK, not the box it sits on, for light and dark */
            out = { ratio: tw / th, trimmed: tc.toDataURL("image/png"), boxed: boxed, L: L, share: S, cover: cover,
                    light: !boxed && S !== null && S > LIGHT,
                    dark: !boxed && L !== null && L < 0.35 && S !== null && S < 0.3 };
            out.thin = isThin(out.light, cover);
          }
        } catch (e) { out = null; }
        cb(out);
      };
      probe.onerror = function () { cb(null); };
      probe.src = src;
    } catch (e) { cb(null); }
  }
  function backing(img, kind) {
    var src = img.currentSrc || img.src;
    if (!src || img.__vpToneFor === src) return;
    img.__vpToneFor = src;
    img.__vpTone = null;
    readTone(src, function (L, S) {
      if ((img.currentSrc || img.src) !== src) return;          /* a newer logo has replaced it */
      img.__vpTone = { L: L, S: S };
      if (kind === "phone") watchLight(img);
      tonePlate(img, kind);
    });
  }
  /* A PHONE IN LIGHT MODE (review of INBOX 1023, 2 Dec 2026). The player's light switch (setLight on the three phone
     pages: body.light) turns the header almost white, and every uploaded logo that was black ink is WHITE by then
     (memory venue-logo-dark-to-light), so white on white with the name hidden = a BLANK header. On a light phone the
     printed sign's rule applies instead of the TV's: a logo whose ink is mostly near white (lightShare over LIGHT)
     sits on a dark plate; a dark or coloured logo needs none. A logo whose colours could not be read (no CORS answer,
     nothing painted) gets a mid-grey plate that white ink and black ink both show on, so the header is never blank.
     The dark phone with a READABLE logo, the TV and the console are exactly as before; an UNREADABLE logo on a dark phone gets the same grey plate (a black logo a venue uploaded itself would otherwise vanish). */
  function lightPhone() {
    try { return !!(d.body && d.body.classList && d.body.classList.contains("light")); } catch (e) { return false; }
  }
  function tonePlate(img, kind) {
    var t = img.__vpTone; if (!t) return;
    var L = t.L, S = t.S;
    img.__vpPlateLight = kind === "phone" && lightPhone();
    if (img.__vpPlateLight) plate(img, (L === null || S === null) ? "grey" : (S > LIGHT ? "dark" : false), kind);
    else if (kind === "phone" && (L === null || S === null)) plate(img, "grey", kind);   /* dark phone, colours unreadable: a self-uploaded black logo must not vanish */
    else {
      plate(img, L !== null && L < DARK, kind);
    }
  }
  /* the player flips the switch mid-game: the plate is decided again from the colours already read (no new read) */
  function watchLight(img) {
    if (img.__vpLightWired) return;
    img.__vpLightWired = true;
    try {
      if (w.MutationObserver && d.body) new w.MutationObserver(function () {
        if (img.__vpTone && img.__vpPlateLight !== lightPhone()) tonePlate(img, "phone");
      }).observe(d.body, { attributes: true, attributeFilter: ["class"] });
    } catch (e) {}
  }
  var PLATES = { "1": "rgba(255,255,255,.8)", dark: "rgba(20,16,25,.92)", grey: "#76767e" };
  function plate(img, on, kind) {
    var s = img.style, k = on === true ? "1" : (on && PLATES[on] ? on : "0");
    img.setAttribute("data-backing", k);
    if (k === "0") { s.background = ""; s.padding = ""; s.borderRadius = ""; s.boxSizing = ""; }
    else {
      var p = Math.max(3, Math.round((parseFloat(s.height) || 40) * 0.07));
      s.boxSizing = "content-box"; s.padding = p + "px"; s.borderRadius = Math.round(p * 1.6) + "px";
      s.background = PLATES[k];
    }
    try { if (kind !== "phone" && w.VP_FIT) w.VP_FIT(); } catch (e) {}
    sized(img);
  }
  /* "vp-logo-sized" on the <img> whenever its box changes here (sized, or given a plate), so a page that
     lines something up with the logo (tv.html's venueplay mark) measures the box as finally drawn. */
  function sized(img) {
    try { var ev = d.createEvent("Event"); ev.initEvent("vp-logo-sized", false, false); img.dispatchEvent(ev); } catch (e) {}
  }

  /* Size this <img> now, again when its picture arrives (that is when its shape is known), and,
     on the TV, again when the screen changes size. Safe to call again on the same element. */
  function fit(img, kind) {
    if (!img) return null;
    kind = kind === "phone" ? "phone" : "tv";
    img.__vpLogoKind = kind;
    if (!img.__vpLogoWired) {
      img.__vpLogoWired = true;
      try { img.addEventListener("load", function () { size(img, img.__vpLogoKind); backing(img, img.__vpLogoKind); }); } catch (e) {}
      if (kind === "tv") {
        try { w.addEventListener("resize", function () { size(img, img.__vpLogoKind); }, { passive: true }); } catch (e) {}
      }
    }
    if (img.complete && img.naturalWidth) backing(img, kind);
    return size(img, kind);
  }

  /* THE TWO LOGOS SIT ON ONE LINE, ON EVERY TV SCREEN (Dean, 2 Nov 2026: with a square or tall venue
     logo, drop the venueplay mark down so the two are vertically centred on each other). A wordmark is
     short, but a square crest is 134px tall on a 1920 TV, so its middle sat about 35px below the venueplay
     mark's, top right. alignMark(corner, img, has) measures what is DRAWN, the logo's box (plate and all)
     and the mark that is showing in the corner (the old one, or the new logo the start show leaves there),
     and moves the whole corner by the difference: down to a square or tall logo's middle (never up), and,
     since 3 Nov 2026, UP to a wide wordmark's middle (isWide, the one shape rule the printed signs use too),
     never above the wordmark's top edge. No logo (has false) leaves the corner exactly where it always was. When either one is not on screen (the ads, or mid-show)
     nothing is measured and nothing moves, and the page measures again on its next change. The start
     show (/app/vp-sting.js) measures the corner as it plays, so it lands on the mark where it now is.
     ONE copy, here: tv.html (its #tvCorner) and the trivia, musical bingo, raffle and members draw
     screens (their .tv-corner) all call it. keepAligned wires a logo so every resize of it (the
     "vp-logo-sized" event, fired by size() and plate()) lines the corner up again. */
  /* THE VENUEPLAY MARK'S BOX, EVEN MID-SHOW (4 Nov 2026, Dean on a real TV: "the logo sat in the middle of the
     screen and dropped the trivia down"). The start show (/app/vp-sting.js) hides the corner's mark with
     .vp-sting-mark while it plays, so this measured nothing mid-show and the corner was lined up on the venue's
     logo only once the show ended: the show's wordmark landed on the un-moved corner, then the mark and the
     TRIVIA title beside it jumped 35px down in one frame. Mid-show the class is lifted for the one measurement
     (no frame is painted in between), so the corner moves to its place under the show's dimmed backdrop. */
  function markBox(corner) {
    if (!corner) return null;
    var hid = corner.classList && corner.classList.contains("vp-sting-mark");
    try {
      var svs = corner.querySelectorAll("svg"), q;
      for (var i = 0; i < svs.length; i++) { q = svs[i].getBoundingClientRect(); if (q.height) return q; }
      if (!hid) return null;
      corner.classList.remove("vp-sting-mark");
      svs = corner.querySelectorAll("svg:not(.vp-newmark)");
      for (var k = 0; k < svs.length; k++) { q = svs[k].getBoundingClientRect(); if (q.height) return q; }
      return null;
    } catch (e) { return null; }
    finally { if (hid && corner.classList) corner.classList.add("vp-sting-mark"); }
  }
  function alignMark(corner, img, has) {
    try {
      if (!corner) return;
      var cur = parseFloat(corner.getAttribute("data-drop")) || 0, want = 0;
      if (has && img) {
        if (!img.complete) return;                              /* its shape is not known yet: vp-logo-sized comes back */
        if (img.naturalWidth) {                                 /* a broken picture: as no logo */
          var wide = isWide(img.naturalWidth / img.naturalHeight);
          var a = img.getBoundingClientRect(); if (!a.height) return;   /* not on screen */
          var mk = markBox(corner);
          if (!mk) return;                                      /* the mark is off (ads) */
          var dy = (a.top + a.height / 2) - ((mk.top + mk.height / 2) - cur);
          if (!wide) want = dy > 0 ? Math.round(dy * 10) / 10 : 0;   /* square or tall: down to its middle, never up */
          /* A WIDE WORDMARK TOO (Dean, 3 Nov 2026: both corner logos and the game's title on ONE line). A short
             wordmark's middle sits about 10px above the venueplay mark's, so the corner lifts to it; never so
             far that the mark would rise above the wordmark's own top edge. */
          /* 12 Nov 2026 (Dean, Caz Reitop's 7.7:1 wordmark): EXACTLY on its middle, whatever its height; the only
             limit is the top of the screen. */
          else { var lift = Math.max(dy, 4 - (mk.top - cur)); want = Math.round(lift * 10) / 10; }
        }
      }
      if (!(has && img)) alignName(corner);
      if (Math.abs(want - cur) < 0.05) return;
      corner.style.transform = want ? "translateY(" + want + "px)" : "";
      if (want) corner.setAttribute("data-drop", String(want)); else corner.removeAttribute("data-drop");
    } catch (e) {}
  }
  /* NO LOGO: THE VENUE'S NAME IS WHERE THE LOGO WOULD BE, ON THE SAME LINE (Dean, 11 Nov 2026: "the venue's logo must
     line up with the venueplay logo: same vertical centre line and the same distance in from the edge"). The name
     (.venuename-left, #venueNameTag, on tv.html and the four game screens) is moved here, measured as drawn: in from
     the left by the mark's own distance in from the right, and down so its middle is the mark's middle (the two are
     in different fonts, so no CSS number can promise it; the CSS 14px/14px is only what shows without this file).
     Again whenever the name changes size (shown, renamed), the screen resizes, the fonts land or the start show ends. */
  function alignName(corner) {
    try {
      var el = d.getElementById("venueNameTag");
      if (!corner || !el || !el.classList || !el.classList.contains("venuename-left")) return;
      if (!el.__vpNameWired) {
        el.__vpNameWired = true;
        var again = function () { alignName(corner); };
        watch(null, again);
        try { if (w.ResizeObserver) new w.ResizeObserver(again).observe(el); } catch (e) {}
      }
      var r = el.getBoundingClientRect(); if (!r.height) return;   /* not on screen (a logo, or the ads) */
      var mk = markBox(corner); if (!mk) return;
      var cur = parseFloat(corner.getAttribute("data-drop")) || 0;
      var mid = mk.top + mk.height / 2 - cur;
      var cs = w.getComputedStyle(el), top = parseFloat(cs.top) || 0, left = parseFloat(cs.left) || 0;
      var want = Math.round((top + mid - (r.top + r.height / 2)) * 10) / 10;
      if (Math.abs(want - top) >= 0.05) el.style.top = want + "px";
      var cp = corner.offsetParent || d.documentElement, np = el.offsetParent || d.documentElement;
      var edge = cp.getBoundingClientRect().right - mk.right;            /* the mark's distance in from the right */
      var wantL = Math.round((left + edge - (r.left - np.getBoundingClientRect().left)) * 100) / 100;
      if (Math.abs(wantL - left) >= 0.05) el.style.left = wantL + "px";
    } catch (e) {}
  }
  /* MEASURE AGAIN WHEN THE PICTURE CHANGES UNDER IT (2 Nov 2026, the trivia demo: the wordmark sat ~90px
     above Tugun's crest). alignMark measures only what is drawn, so whenever it ran while the start show
     (/app/vp-sting.js) had the mark hidden, it changed nothing, and nothing asked again: the show ending puts
     a new mark in the corner without anything else happening. So again when the show ends ("vp-sting-done",
     fired by vp-sting.js on window however it ended), when the logo's picture finishes loading, and when the
     screen changes size (the corner is sized in cqw). tv.html wires its alignCorner here too. */
  function watch(img, go) {
    try { w.addEventListener("vp-sting-done", go); } catch (e) {}
    try { w.addEventListener("resize", go, { passive: true }); } catch (e) {}
    try { if (img) img.addEventListener("load", go); } catch (e) {}
    /* and when the web fonts land: the corner's rows re-flow and the mark inside it moves a few px */
    try { if (d.fonts) { d.fonts.addEventListener("loadingdone", go); if (d.fonts.ready) d.fonts.ready.then(go); } } catch (e) {}
  }
  function keepAligned(img, corner, has) {
    var go = function () { alignMark(corner, img, typeof has === "function" ? has() : true); };
    if (!img || !corner) return go;
    if (!img.__vpMarkWired) {
      img.__vpMarkWired = true;
      try { img.addEventListener("vp-logo-sized", go); } catch (e) {}
      watch(img, go);
    }
    go();
    return go;
  }

  /* THE VENUE'S NAME AS TEXT, TOP LEFT OF A PHONE, WHEN IT HAS NO LOGO (option 5, Dean 3 Nov 2026). The logo wins:
     never both. Never cut short: a long name steps down to 16px (.vname.long) and wraps. One copy for every player
     phone (trivia's first, 3 Nov; musical bingo's, 4 Nov). el is the header's .vname. */
  function headerName(el, logo, name) {
    if (!el) return;
    var nm = String(name || "").trim();
    if (logo) { el.classList.add("hidden"); return; }
    if (nm) { el.textContent = nm; el.classList.toggle("long", nm.length > 24); }
    el.classList.remove("hidden");
  }

  /* EVERY PLAYER PHONE'S HEADER, IN ONE PLACE (INBOX 1023, Dean 2 Dec 2026: the venue's REAL uploaded logo on the phone
     header, its name as text only when it has none). img is the header's #venueLogo, nameEl its .vname, logo the
     logo_url /join/info hands over, name the venue's name. A logo that will not load (a deleted file, a storage blip)
     puts the NAME back and is not tried again on the next poll, so a broken picture never sits in the header. Never
     throws: a game screen and the join flow must not stop for a logo. */
  function phoneHeader(img, nameEl, logo, name) {
    try {
      var src = (typeof logo === "string" && /^(https:\/\/|\/[^\/])/.test(logo)) ? logo : "";
      if (img && src && img.__vpLogoFailed === src) src = "";
      if (img) {
        if (!img.__vpLogoFallback) {
          img.__vpLogoFallback = true;
          img.addEventListener("error", function () {
            img.__vpLogoFailed = img.__vpLogoSrc || "";
            img.classList.add("hidden");
            headerName(img.__vpLogoNameEl, "", img.__vpLogoName);
          });
        }
        img.__vpLogoNameEl = nameEl; img.__vpLogoName = name;
        if (src) {
          if (img.__vpLogoSrc !== src) { img.__vpLogoSrc = src; img.src = src; }
          img.alt = String(name || "").trim();                  /* the name is hidden while the logo shows: a screen reader reads it here */
          img.classList.remove("hidden");
          fit(img, "phone");
        } else {
          img.classList.add("hidden");
        }
      }
      headerName(nameEl, src, name);
    } catch (e) {
      try { if (img) img.classList.add("hidden"); headerName(nameEl, "", name); } catch (e2) {}
    }
  }

  w.VPVenueLogo = { phoneHeader: phoneHeader, safeShare: safeShare, alignMark: alignMark, alignName: alignName, markBox: markBox, headerName: headerName, keepAligned: keepAligned, watch: watch, box: box, limits: limits, fit: fit, lightness: lightness, lightShare: lightShare, readTone: readTone, lightPhone: lightPhone, PLATES: PLATES, analyse: analyse, isWide: isWide, inkCover: inkCover, isThin: isThin, BAND_RATIO: BAND_RATIO, THIN: THIN, DARK: DARK, LIGHT: LIGHT, TV: TV, PHONE: PHONE };
})(window, document);
