/* PRESS AND HOLD TO END (Jobs row 233, Dean 3 Dec 2026: "one screen per moment" with the hold to end from look C).
   A button that only acts when held for HOLD_MS. A fill runs across it while it is held; letting go early, sliding off
   it or a second finger cancels, and a quick tap shows a one-line hint ("Hold the button to end the round").
   A click with no pointer behind it (event.detail === 0: Enter or Space on a keyboard, a switch, a screen reader, or a
   script's el.click()) does NOT end anything by itself: it calls opts.ask(), which is the console's own "Are you sure?"
   box, exactly as before the hold existed. opts.holding() false means the button is a plain button right now (End game
   with nothing running): a tap or a click calls opts.done() at once.

   VPPressHold.attach(button, { ms, holding, done, ask, label, keep, hint })   -> { cancel(), state() }
   VPPressHold.HOLD_MS, VPPressHold.TAP_MS. Pure DOM and timers, no network.
   VPPressHold.busy() is true while a finger is holding one; VPPressHold.whenIdle(fn) runs fn once when no hold is running
   (the console holds its repaint until then, so the button under the finger is never swapped mid-hold).
   Review 3 Dec 2026 (M1): a hold whose button has left the page never fires; the page going to the background
   (visibilitychange hidden, pagehide) cancels every hold; a keyboard click is never swallowed by an earlier hold.
   The buzz when a hold fires is VPCelebrate.buzz (/app/vp-celebrate.js, loaded by the console): nothing else calls the vibration
   API, so a demo page stays still (release-check "nothing buzzes a phone except vp-celebrate.js").
   Not /app/vp-hold.js: that one is the draw and number hold (VP_HOLD) on the bingo, musical and raffle consoles. */
(function (root) {
  var HOLD_MS = 1500, TAP_MS = 400, HINT_MS = 3000;
  function now() { return Date.now(); }
  var live = [], idle = [];                         // the holds running now; what waits for them
  function busy() { return live.length > 0; }
  function whenIdle(fn) { if (!busy()) { fn(); return; } if (idle.indexOf(fn) < 0) idle.push(fn); }
  function flush() {
    if (busy() || !idle.length) return;
    var q = idle; idle = [];
    for (var i = 0; i < q.length; i++) { try { q[i](); } catch (e) {} }
  }
  function abortAll() {
    var l = live.slice();
    for (var i = 0; i < l.length; i++) l[i]();
  }
  function gone(b) { return b.isConnected === false; }   // left the page (a fake button with no isConnected is on it)
  function attach(btn, opts) {
    opts = opts || {};
    var ms = opts.ms || HOLD_MS;
    var label = opts.label || (btn.textContent || "").trim();
    var keep = opts.keep || "Keep holding...";
    var holding = opts.holding || function () { return true; };
    var t0 = 0, timer = null, raf = null, fired = false;
    var plain0 = 0;                                       // a press on the button while it is a plain button (holding() false)
    var fill = btn.querySelector && btn.querySelector(".vp-press-fill");
    var txt = btn.querySelector && btn.querySelector(".vp-press-txt");
    if (!fill && btn.ownerDocument) {
      btn.textContent = "";
      fill = btn.ownerDocument.createElement("i"); fill.className = "vp-press-fill"; fill.setAttribute("aria-hidden", "true");
      txt = btn.ownerDocument.createElement("span"); txt.className = "vp-press-txt"; txt.textContent = label;
      btn.appendChild(fill); btn.appendChild(txt);
    }
    btn.classList && btn.classList.add("vp-press");
    function say(s) { if (txt) txt.textContent = s; }
    function paint(p) { if (fill) fill.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + "%"; }
    function hint() {
      if (!opts.hint) return;
      var h = typeof opts.hint === "function" ? opts.hint() : null;
      if (h && h.classList) { h.classList.add("on"); clearTimeout(h._vpHoldT); h._vpHoldT = setTimeout(function () { h.classList.remove("on"); }, HINT_MS); }
    }
    function stop() {
      if (timer) { clearTimeout(timer); timer = null; } if (raf) { clearInterval(raf); raf = null; }
      var i = live.indexOf(quiet); if (i >= 0) live.splice(i, 1);
    }
    function quiet() { if (!t0) return; t0 = 0; stop(); paint(0); say(label); flush(); }   // cancelled with no hint
    function fire() {
      if (gone(btn)) { quiet(); return; }                // its button left the page mid-hold: never end anything from there
      stop(); fired = true; t0 = 0; paint(1); say(label);
      try { if (root.VPCelebrate && root.VPCelebrate.buzz) root.VPCelebrate.buzz(30); } catch (e) {}   // the one place that buzzes (and stays quiet on a demo)
      setTimeout(function () { paint(0); }, 250);
      try { opts.done && opts.done(); } finally { flush(); }
    }
    function start(ev) {
      fired = false;                                      // a new press: a finished hold that ended with no click is over
      plain0 = 0;
      if (!holding()) { plain0 = now(); return; }         // (re-check 3 Dec 2026: End game with nothing live swallowed a tap)
      if (t0) { cancel(); return; }                       // a second finger cancels
      if (ev && ev.preventDefault) ev.preventDefault();
      if (gone(btn)) return;
      t0 = now(); live.push(quiet);
      timer = setTimeout(fire, ms);
      raf = setInterval(function () { if (gone(btn)) { quiet(); return; } var p = (now() - t0) / ms; paint(p); if (p > TAP_MS / ms) say(keep); }, 50);
    }
    /* Let go before the hold is done: nothing ends, and the one line under the bar says how ("Hold the button to end
       the round"), for a quick tap and for a press let go at 1 s alike (review 3 Dec 2026, S5). */
    function cancel() {
      if (!t0) return;
      t0 = 0; stop(); paint(0); say(label);
      hint(); flush();
    }
    /* A touch keeps its pointer on the button it started on (implicit capture), so pointerleave never comes while the
       finger slides away: sliding off is measured against the button's box. */
    /* A PLAIN BUTTON PRESSED AND HELD (Erica Hotel, live demo 17 Dec 2026: "End game wasn't working when he held it down").
       With nothing live (the winners up after End round, a round's board) End game is a plain tap, but it still reads "Press
       and hold", so a host holds it. A touch held past the long-press time is not a tap: Chrome on Android sends no click
       after it and iOS may not either, so the click this button waited for never came and nothing ended. A press held at
       least TAP_MS and let go on the button now acts on the release (a moment later, so a click that does follow lands on
       this button and is swallowed, never on whatever is under a closing menu). A quick tap still acts on its click. */
    function plainUp() {
      var t = plain0; plain0 = 0;
      if (!t || now() - t < TAP_MS || gone(btn)) return;
      fired = true;
      setTimeout(function () { if (!gone(btn)) { opts.done && opts.done(); } }, 200);
    }
    function up() { if (plain0) { plainUp(); return; } cancel(); }
    function off() { plain0 = 0; cancel(); }
    function move(ev) {
      if (plain0 && ev && ev.clientX != null && btn.getBoundingClientRect) {
        var r = btn.getBoundingClientRect();
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) plain0 = 0;
      }
      if (!t0 || !ev || ev.clientX == null || !btn.getBoundingClientRect) return;
      var b = btn.getBoundingClientRect(), x = ev.clientX, y = ev.clientY;
      if (x < b.left || x > b.right || y < b.top || y > b.bottom) cancel();
    }
    function onClick(ev) {
      if (fired) {                                        // the click that ends a completed hold: a pointer's click only.
        fired = false;                                    // A keyboard click (detail 0) after a hold that ended with no
        if (!(ev && ev.detail === 0)) return;             // click (slid off, page hidden) still asks (review 3 Dec, S2)
      }
      if (!holding()) { opts.done && opts.done(); return; }
      if (ev && ev.detail === 0) { opts.ask && opts.ask(); return; }   // keyboard, switch, screen reader, script
      /* a real pointer tap that was not a hold: nothing ends (the hint already showed on the release) */
    }
    if (btn.addEventListener) {
      btn.addEventListener("pointerdown", start);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointercancel", off);
      btn.addEventListener("pointerleave", off);
      btn.addEventListener("pointermove", move);
      btn.addEventListener("lostpointercapture", cancel);
      btn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
      btn.addEventListener("click", onClick);
    }
    return { start: start, cancel: cancel, move: move, click: onClick, state: function () { return { holding: !!t0, fired: fired }; } };
  }
  var doc = root.document;
  if (doc && doc.addEventListener) doc.addEventListener("visibilitychange", function () { if (doc.hidden) abortAll(); });
  if (root.addEventListener) root.addEventListener("pagehide", abortAll);
  root.VPPressHold = { attach: attach, HOLD_MS: HOLD_MS, TAP_MS: TAP_MS, HINT_MS: HINT_MS, busy: busy, whenIdle: whenIdle };
})(typeof window !== "undefined" ? window : this);
