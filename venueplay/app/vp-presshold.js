/* PRESS AND HOLD TO END (Jobs row 233, Dean 3 Dec 2026: "one screen per moment" with the hold to end from look C).
   A button that only acts when held for HOLD_MS. A fill runs across it while it is held; letting go early, sliding off
   it or a second finger cancels, and a quick tap shows a one-line hint ("Hold the button to end the round").
   A click with no pointer behind it (event.detail === 0: Enter or Space on a keyboard, a switch, a screen reader, or a
   script's el.click()) does NOT end anything by itself: it calls opts.ask(), which is the console's own "Are you sure?"
   box, exactly as before the hold existed. opts.holding() false means the button is a plain button right now (End game
   with nothing running): a tap or a click calls opts.done() at once.

   VPPressHold.attach(button, { ms, holding, done, ask, label, keep, hint })   -> { cancel(), state() }
   VPPressHold.HOLD_MS, VPPressHold.TAP_MS. Pure DOM and timers, no network.
   Not /app/vp-hold.js: that one is the draw and number hold (VP_HOLD) on the bingo, musical and raffle consoles. */
(function (root) {
  var HOLD_MS = 1500, TAP_MS = 400, HINT_MS = 3000;
  function now() { return Date.now(); }
  function attach(btn, opts) {
    opts = opts || {};
    var ms = opts.ms || HOLD_MS;
    var label = opts.label || (btn.textContent || "").trim();
    var keep = opts.keep || "Keep holding...";
    var holding = opts.holding || function () { return true; };
    var t0 = 0, timer = null, raf = null, fired = false;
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
    function stop() { if (timer) { clearTimeout(timer); timer = null; } if (raf) { clearInterval(raf); raf = null; } }
    function fire() {
      stop(); fired = true; t0 = 0; paint(1); say(label);
      try { if (root.navigator && root.navigator.vibrate) root.navigator.vibrate(30); } catch (e) {}
      setTimeout(function () { paint(0); }, 250);
      opts.done && opts.done();
    }
    function start(ev) {
      if (!holding()) return;
      if (t0) { cancel(); return; }                       // a second finger cancels
      if (ev && ev.preventDefault) ev.preventDefault();
      fired = false; t0 = now();
      timer = setTimeout(fire, ms);
      raf = setInterval(function () { var p = (now() - t0) / ms; paint(p); if (p > TAP_MS / ms) say(keep); }, 50);
    }
    function cancel() {
      if (!t0) return;
      var held = now() - t0; t0 = 0; stop(); paint(0); say(label);
      if (held < TAP_MS) hint();
    }
    /* A touch keeps its pointer on the button it started on (implicit capture), so pointerleave never comes while the
       finger slides away: sliding off is measured against the button's box. */
    function move(ev) {
      if (!t0 || !ev || ev.clientX == null || !btn.getBoundingClientRect) return;
      var b = btn.getBoundingClientRect(), x = ev.clientX, y = ev.clientY;
      if (x < b.left || x > b.right || y < b.top || y > b.bottom) cancel();
    }
    function onClick(ev) {
      if (fired) { fired = false; return; }               // the click that ends a completed hold
      if (!holding()) { opts.done && opts.done(); return; }
      if (ev && ev.detail === 0) { opts.ask && opts.ask(); return; }   // keyboard, switch, screen reader, script
      /* a real pointer tap that was not a hold: nothing ends (the hint already showed on the release) */
    }
    if (btn.addEventListener) {
      btn.addEventListener("pointerdown", start);
      btn.addEventListener("pointerup", cancel);
      btn.addEventListener("pointercancel", cancel);
      btn.addEventListener("pointerleave", cancel);
      btn.addEventListener("pointermove", move);
      btn.addEventListener("lostpointercapture", cancel);
      btn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
      btn.addEventListener("click", onClick);
    }
    return { start: start, cancel: cancel, move: move, click: onClick, state: function () { return { holding: !!t0, fired: fired }; } };
  }
  root.VPPressHold = { attach: attach, HOLD_MS: HOLD_MS, TAP_MS: TAP_MS };
})(typeof window !== "undefined" ? window : this);
