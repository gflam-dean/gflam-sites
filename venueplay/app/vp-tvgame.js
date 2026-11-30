/* vp-tvgame.js  -- THE PIECES EVERY GAME WALL SHARES, IN ONE PLACE (4 Nov 2026).

   Trivia got its new look first (3 Nov 2026), and two of its pieces are the same on every game wall:

     1. THE GAME'S NAME (Dean, 3 Nov 2026: "The title of the game needs to be clearer on each TV"). The name in
        Anton, white, at 2.6cqw (50px on a 1920 set, 33px on 1280), alone in the top line between the venue's
        logo (top left) and ours (top right), inside 20cqw to 80cqw, on the SAME centre line as the corner logos.
        Markup: <div class="toplbl"><span class="tl-night">Musical bingo</span></div> inside a .layer.
        VPTvGame.alignTitles() sets each one on the corner mark's centre line (measured, never a fixed offset).
     2. THE JOIN SCREEN (the approved v5 join): the QR big on the left, SCAN TO PLAY huge on the right, "or go to
        venueplay.com.au/play" under it, the code in a pink-edged box with CODE inside, no player count (the host
        console has it). Markup: a .layer.join holding .lobbyrow > .qrbig, .jright > .scanplay, .joinurl, .codebox.

   They lived inside app/trivia/screen.html, and the musical bingo wall needed exactly the same rules, so they
   moved here rather than be copied (the rule behind most faults in this codebase: one answer in one place).

   WHY A SCRIPT AND NOT A STYLESHEET. /app/vp-oldtv.js rewrites the cqw sizes for an older television, and it
   reads <style> elements only, never a linked .css file. So this adds one <style id="vpTvGameCss"> to the head
   the moment it runs. Load it in the <head> AFTER the page's own <style> and BEFORE /app/vp-oldtv.js, so an old
   set's first frame is already right and these rules win over the page's plainer lobby rules.

   Loaded by app/trivia/screen.html and app/musical/screen.html. Measured in Chrome by
   tools/trivia-newlook-in-chrome.test.py and tools/musical-newlook-in-chrome.test.py. ES5, no dependencies. */
(function (w, d) {
  "use strict";
  var CSS =
    ".toplbl{position:absolute;left:calc(20cqw);right:20cqw;top:2.5cqw;display:flex;align-items:baseline;justify-content:center;text-align:center;white-space:nowrap;overflow:hidden;color:#fff;line-height:1.15}\n" +
    ".toplbl .tl-night{font-family:'Anton',sans-serif;font-weight:400;font-size:2.6cqw;letter-spacing:.02em;text-transform:uppercase;color:#fff}\n" +
    ".srt{position:absolute;left:50%;top:50%;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}\n" +
    ".layer.join{display:block;padding:0;text-align:left}\n" +
    ".layer.join .lobbyname{display:none}\n" +
    ".layer.join .lobbyrow{position:absolute;left:calc(10.6cqw);top:11.46cqw;margin:0}\n" +
    ".layer.join .qrbig{width:31.25cqw;height:31.25cqw;padding:2.1cqw;border-radius:1.6cqw;box-shadow:none}\n" +
    ".layer.join .jright{position:absolute;left:calc(46.6cqw);right:5cqw;top:11.46cqw;height:31.25cqw;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}\n" +
    ".layer.join .scanplay{font-family:'Anton',sans-serif;text-transform:uppercase;font-size:7.8cqw;line-height:.92;color:#fff;margin:0;white-space:nowrap}\n" +
    ".layer.join .joinurl{font-family:'Hanken Grotesk',sans-serif;font-weight:800;font-size:2.5cqw;line-height:1.2;color:#fff;margin-top:1.5cqw}\n" +
    ".layer.join .joinurl .jor{color:#8A8A95}\n" +
    ".layer.join .joinurl b{font-weight:800}\n" +
    ".layer.join .codebox{display:flex;align-items:center;margin-top:2.6cqw;padding:1.6cqw 2.4cqw;border:.16cqw solid var(--pink);border-radius:1.15cqw;background:#1A1A1F}\n" +
    ".layer.join .codelbl{font-family:'JetBrains Mono',monospace;font-weight:700;text-transform:none;font-size:1.67cqw;color:#8A8A95;margin-right:2.4cqw}\n" +
    ".layer.join .codeval{font-family:'JetBrains Mono',monospace;font-weight:500;font-size:7.8cqw;line-height:1;color:#fff;letter-spacing:.06em;background:none;border:none;padding:0;border-radius:0}\n" +
    ".layer.join .jsub{position:absolute;left:0;right:0;top:46cqw;margin:0;text-align:center}\n" +
    ".layer.join.ready .jsub{display:none}\n" +
    ".layer.join .hostline{position:absolute;left:0;right:0;top:49cqw;margin:0;text-align:center}\n";
  try {
    if (d && !d.getElementById("vpTvGameCss")) {
      var st = d.createElement("style");
      st.id = "vpTvGameCss";
      st.textContent = CSS;
      (d.head || d.documentElement).appendChild(st);
    }
  } catch (e) {}
  /* Each game name on the centre line of the venueplay corner mark, which itself moves to the middle of a
     square venue logo (VPVenueLogo.alignMark), so the logos and the name share one line. */
  function alignTitles() {
    try {
      /* the mark's box even while the start show hides it (4 Nov 2026), so the title is on the logos' line before
         the show ends, not dropped after (VPVenueLogo.markBox; the svg's own box when that is not loaded) */
      var cn = d.querySelector(".tv-corner"), mb = (w.VPVenueLogo && w.VPVenueLogo.markBox) ? w.VPVenueLogo.markBox(cn) : null;
      if (!mb) { var mk = d.querySelector(".tv-corner svg"); if (!mk) return; mb = mk.getBoundingClientRect(); }
      if (!(mb.height > 0)) return;
      var mid = mb.top + mb.height / 2, ls = d.querySelectorAll(".layer .toplbl");
      /* HOSTED BY (Dean, 11 Nov 2026): the name and the "hosted by" line under it are ONE block, centred on the venue
         logo's middle, so the name sits higher by half the line. VPHostedBy.titleTop says where; null when no card. */
      var hb = (w.VPHostedBy && w.VPHostedBy.titleTop) ? w.VPHostedBy.titleTop : null;
      for (var i = 0; i < ls.length; i++) { var l = ls[i], h = l.offsetHeight; if (!h) continue;
        var lay = l.parentNode, lt = lay ? lay.getBoundingClientRect().top : 0;
        var want = hb ? hb(l) : null;
        var y = want == null ? mid - lt - h / 2 : want - lt;
        /* only a wall the fit has actually MOVED (a style transform), and never a layer that fits itself (data-fit-self:
           the raffle and members look): on a 16:9 screen the fit writes no transform, so the name is exactly where it was */
        if (want == null && lay && lay.style && lay.style.transform && !(lay.hasAttribute && lay.hasAttribute("data-fit-self"))) {
          var cap = clearAbove(l, lay, h); if (cap != null && y > cap) y = cap; }
        var top = Math.round(y) + "px"; if (l.style.top !== top) l.style.top = top; }
    } catch (e) {}
  }
  /* NEVER ON THE WALL'S FIRST LINE (Monday real night, 30 Nov 2026, step 6: at a 1512x682 window "TRIVIA" sat on the
     question's first line). The name goes on the corner logos' line, which is placed on the WINDOW; the wall under it
     is lifted and shrunk by /app/vp-fit.js to fit a window wider than 16:9, so the wall's first line can rise to
     that line. This is the lowest the name may sit, in the wall's own unscaled pixels (the same units as its top):
     its bottom a small gap (0.8% of the wall's width) above the highest thing the wall paints under the name's
     columns. Pure layout units, so the fit's transform never changes the answer and the two cannot chase each
     other. A box that starts in the name's own band (a whole-wall frame) is looked into, not counted. null: nothing
     under the name. Called only for a wall the fit has moved and never for a data-fit-self layer (review, 30 Nov: the
     raffle look stage's name lifted 10-15 px on 16:9 when this ran everywhere). Units (inherited, about 3 px at scale
     0.93): the caller's y comes from screen pixels while this cap is in the wall's unscaled pixels. */
  function clearAbove(l, lay, h) {
    if (!lay || !lay.getBoundingClientRect) return null;
    var lb = lay.getBoundingClientRect(), s = lay.offsetWidth ? lb.width / lay.offsetWidth : 1;
    if (!(s > 0)) return null;
    var nm = l.querySelector(".tl-night") || l, nb = nm.getBoundingClientRect();
    if (!(nb.width > 0)) return null;
    var band = 0.025 * lay.offsetWidth + h, best = null;   /* the name's own band: its top (2.5cqw above) and its height */
    function look(el, depth) {
      var ks = el.children;
      for (var k = 0; k < ks.length; k++) {
        var c = ks[k];
        if (c === l || (c.classList && c.classList.contains("hidden"))) continue;
        var cs = w.getComputedStyle(c);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed") continue;
        var r = c.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0) || r.right <= nb.left || r.left >= nb.right) continue;
        var t = (r.top - lb.top) / s;
        if (t < band) { if (depth < 6) look(c, depth + 1); continue; }
        if (best === null || t < best) best = t;
      }
    }
    look(lay, 0);
    return best === null ? null : Math.max(0, best - 0.008 * lay.offsetWidth - h);
  }
  w.VPTvGame = { css: CSS, alignTitles: alignTitles };
})(window, document);
