/* ONE TAP, ONE STEP (touch run 27 Dec 2026, Jobs rows 884 and 885; builds/touch-run-27dec.md items 1 and 2). On the trivia
   console the main button changes under the finger: Reveal answer becomes Next question in the same spot, Open lobby
   becomes Start round, Start round becomes First question. A quick double tap (90 to 220 ms) therefore pressed BOTH: the
   answer was skipped, a question went up with no pause, a round started with nobody in the lobby, and Reveal leaderboard
   was sent twice.

   Two rules, for a tap from a finger or a mouse (a click with event.detail > 0) on a button inside the console's action
   area:
     1. a second tap within MS (600 ms) of the last tap that went through is ignored, whatever button is now there;
     2. a button that has just come into that area (the labels there changed: a new button in the same spot) ignores taps
        for MS, so a tap that was meant for the old button never lands on the new one (an automatic reveal that swaps
        Reveal answer for Next question as the host taps, a slow reply that lands between two taps).
   An ignored tap is swallowed whole (capture phase: preventDefault and stopImmediatePropagation), so no click handler of
   the page ever sees it. A click with no pointer behind it (event.detail === 0: Enter or Space on a keyboard, a switch, a
   screen reader, or a script's el.click()) is never held back: the guard is for fingers. Hold buttons (.vp-press, the
   press and hold to end, /app/vp-presshold.js) are left alone: they act on a 1.5 s hold, never on a click.

   VPTapGuard.make({ ms, now })                -> { allow(ev), look(labels), ms }   the pure rule, fake-clock testable
   VPTapGuard.install(doc, areaIds, { ms, moment }) -> the guard: one capture listener on doc for buttons inside those ids,
                                                   and a MutationObserver on each area that calls look() on every change.
   moment() (optional) names the step the console is on (trivia: the status and the question's seq). It is looked at with the
   labels, so a NEW step whose button has the SAME words as the last one (a paper round's "Next question" after a slow reply,
   review 28 Dec 2026 SHOULD 1) still counts as a new button in the spot.
   opts.quiet (optional ids): buttons there are guarded by both rules like the areas, but their words are never looked at (a
   button whose label counts down every second, the vp-ask.js prompt). opts.follow (optional ids): a finger tap there is
   swallowed inside either window, but a tap that goes through does not start one, so taps there never hold each other back
   (the real-balls grid: two numbers called fast both count; a number tapped 90 ms after Not a win does not). 28 Dec 2026.
   A held Enter or Space (keydown with event.repeat) on a guarded button is swallowed too, so a key held down never fires the
   step twice (review 28 Dec 2026 SHOULD 3); one press of a key is never held back.
   When "Tap again to reveal now" runs out after 4 s the button's words go back to Reveal answer, and that change makes it
   inert for 600 ms (4.0 to 4.6 s): harmless, a tap there would only arm it again (review 28 Dec 2026 NIT 1).
   A STEP THAT CHANGES WITH NO REPAINT (review 28 Dec 2026 MUST 1). The observer only sees the four areas, and the click-time
   look() dates a change it finds to the tap itself, so a step that moved with nothing redrawn (a draw id landing from the
   network, a saved pattern applied at load) made the NEXT tap, however late, look like a tap on a new button: the first
   number of every real-balls game was swallowed. install() therefore also looks every TICK_MS (150 ms, setInterval, in a
   try/catch), so such a change is dated within 150 ms of when it happened and its 600 ms are long over by a later tap.
   opts.every (optional) stands in for setInterval in a test. Trivia's moment changes come with a repaint, so for trivia the
   tick only ever finds what the observer already saw.
   Notes (review 28 Dec 2026 NIT 1 and 4): an id in areas or quiet that is a BUTTON itself (bingo's callerWinBtn, musical's
   carryEnd) has its own words never looked at, because querySelectorAll("button") finds only buttons inside it; today those
   words never change, so that is harmless, and quiet works the same way on purpose. The held-key guard covers areas, quiet
   AND follow (a held Enter on Undo must not take back one number per repeat).
   Pure DOM and timers, no network. */
(function (root) {
  var MS = 600, TICK_MS = 150;
  function make(opts) {
    opts = opts || {};
    var ms = opts.ms || MS;
    var now = opts.now || function () { return Date.now(); };
    var lastTap = -1e15, changedAt = -1e15, lastLabels = null;
    return {
      ms: ms,
      /* the labels on the buttons in the area now, in order; a change from the last look starts rule 2's window */
      look: function (labels) {
        var k = (labels || []).join("\u0001");
        if (lastLabels !== null && k !== lastLabels) changedAt = now();
        lastLabels = k;
      },
      /* true: let this tap through (and start rule 1's window, unless noWindow); false: swallow it */
      allow: function (ev, noWindow) {
        if (!ev || !(ev.detail > 0)) return true;            // no pointer behind it: a keyboard, a switch, a script
        var t = now();
        if (t - lastTap < ms) return false;                  // rule 1: the second tap of a double tap
        if (t - changedAt < ms) return false;                // rule 2: a button that just came into the spot
        if (!noWindow) lastTap = t;
        return true;
      }
    };
  }
  function labelsIn(doc, ids, moment) {
    var out = [];
    if (moment) { try { out.push("@" + moment()); } catch (e) {} }   // the step the console is on, before the buttons
    for (var i = 0; i < ids.length; i++) {
      var a = doc.getElementById(ids[i]); if (!a) continue;
      var bs = a.querySelectorAll("button");
      for (var j = 0; j < bs.length; j++) {
        var b = bs[j];
        if (b.style && b.style.display === "none") continue;
        out.push((b.id || "") + ":" + String(b.textContent || "").trim());
      }
    }
    return out;
  }
  function areaOf(el, ids) {
    for (var n = el; n; n = n.parentNode) { if (n.id && ids.indexOf(n.id) >= 0) return n; }
    return null;
  }
  function install(doc, ids, opts) {
    var g = make(opts);
    var moment = opts && typeof opts.moment === "function" ? opts.moment : null;
    var quiet = (opts && opts.quiet) || [], follow = (opts && opts.follow) || [];
    function look() { g.look(labelsIn(doc, ids, moment)); }
    look();
    doc.addEventListener("click", function (e) {
      var t = e.target, b = t && t.closest ? t.closest("button") : null;
      if (!b) return;
      var inMain = !!areaOf(b, ids) || !!areaOf(b, quiet), inFollow = !inMain && !!areaOf(b, follow);
      if (!inMain && !inFollow) return;
      if (b.classList && b.classList.contains("vp-press")) return;   // a hold, not a tap
      look();                                                        // a change the observer has not reported yet
      if (g.allow(e, inFollow)) return;
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
    doc.addEventListener("keydown", function (e) {
      if (!e.repeat || (e.key !== "Enter" && e.key !== " ")) return;   // only a key HELD down (auto-repeat)
      var t = e.target, b = t && t.closest ? t.closest("button") : null;
      if (!b || !(areaOf(b, ids) || areaOf(b, quiet) || areaOf(b, follow))) return;
      if (b.classList && b.classList.contains("vp-press")) return;
      e.stopImmediatePropagation(); e.preventDefault();   // no activation for the repeat
    }, true);
    /* the tick: a step change with no repaint is dated near when it happened, not at the next tap (MUST 1 above) */
    var every = (opts && typeof opts.every === "function") ? opts.every : (typeof setInterval === "function" ? setInterval : null);
    var timer = null;
    if (every) { try { timer = every(function () { try { look(); } catch (e) {} }, TICK_MS); } catch (e) {} }
    /* the page is going away (or into the back/forward cache): stop the tick so it never runs for a page nobody sees */
    var win = (opts && opts.win) || doc.defaultView || root, clear = (opts && typeof opts.clear === "function") ? opts.clear : (typeof clearInterval === "function" ? clearInterval : null);
    if (timer != null && clear && win && typeof win.addEventListener === "function") {
      try { win.addEventListener("pagehide", function () { try { clear(timer); } catch (e) {} }); } catch (e) {}
    }
    if (typeof MutationObserver === "function") {
      var mo = new MutationObserver(look);
      for (var i = 0; i < ids.length; i++) {
        var a = doc.getElementById(ids[i]);
        if (a) mo.observe(a, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["style"] });
      }
    }
    g.relook = look;
    return g;
  }
  root.VPTapGuard = { MS: MS, TICK_MS: TICK_MS, make: make, install: install, labelsIn: labelsIn };
})(typeof window !== "undefined" ? window : this);
