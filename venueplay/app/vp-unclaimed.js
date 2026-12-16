/* ============================================================================
   UNCLAIMED PRIZES, ON THE HOST'S CONSOLE ONLY (Dean, 16 Nov 2026, Jobs row 458; ported 14 Dec 2026).

   The host is the one person who knows whether a prize was handed over, so the host is told, quietly, what tonight
   still waits on them, in the words of the console's own buttons: a raffle prize not yet marked (We have a winner, or
   Not here, draw again), or a musical bingo claim not yet checked (Confirm winner, or Not a winner, play on). It is NEVER on the TV or any big screen: this script is loaded by the raffle and musical host
   consoles only, asks the host-only route POST /host/unclaimed with the host's own sign-in, and paints one small
   line on the console. Nothing here is broadcast, and it names a prize and a ticket number, never a person.

   It asks only while the console is on screen (a tab in the background asks nothing), and asks nothing more about a
   night once the Worker says that night has ended; a new night on the same console is asked about again (review
   14 Dec 2026, S1).

     VPUnclaimed.words(items)   -> "" when there is nothing, else plain sentences
     VPUnclaimed.start({ post: apiPost, session: fn, el: element, every: ms, doc: document })
   ========================================================================== */
(function (root) {
  "use strict";
  function ticket(n) { var s = String(n == null ? "" : n); return s ? "ticket " + s : "a ticket"; }
  function list(lines, total) {
    var shown = lines.slice(0, 4).join(", ");
    return shown + (total > 4 ? ", and " + (total - 4) + " more" : "");
  }
  function words(items) {
    items = items || [];
    var raffle = items.filter(function (it) { return it && it.kind === "raffle"; });
    var claims = items.filter(function (it) { return it && it.kind === "claim"; });
    var out = [];
    if (raffle.length) {
      out.push((raffle.length === 1 ? "1 raffle prize is" : raffle.length + " raffle prizes are") + " still waiting to be handed over: " +
        list(raffle.map(function (it) { return ticket(it.ticket) + (it.prize ? " (" + it.prize + ")" : ""); }), raffle.length) +
        ". Tap We have a winner or Not here, draw again.");
    }
    if (claims.length) {
      out.push((claims.length === 1 ? "1 musical bingo claim is" : claims.length + " musical bingo claims are") +
        " still waiting to be checked. Tap Confirm winner or Not a winner, play on.");
    }
    return out.length ? out.join(" ") + " Only you can see this." : "";
  }
  function paint(el, items) {
    var w = words(items);
    if (!el) return w;
    el.textContent = w;
    if (el.classList) el.classList.toggle("hidden", !w);
    if (el.style) el.style.display = w ? "" : "none";
    return w;
  }
  function start(o) {
    o = o || {};
    var timer = null, endedFor = "", stopped = false;
    var d = o.doc || root.document;
    function onScreen() { try { return !d || !d.visibilityState || d.visibilityState === "visible"; } catch (e) { return true; } }
    function stop() { stopped = true; if (timer) clearInterval(timer); timer = null; }
    function ask() {
      if (stopped || !onScreen()) return Promise.resolve("");
      var sid = typeof o.session === "function" ? o.session() : "";
      if (!sid || sid === endedFor || typeof o.post !== "function") { if (sid && sid === endedFor) paint(o.el, []); return Promise.resolve(""); }
      return o.post("/host/unclaimed", { session_id: sid })
        .then(function (r) { if (r && r.ended) { endedFor = sid; return paint(o.el, []); } return paint(o.el, (r && r.items) || []); })
        .catch(function () { return ""; });   // best effort: a console is never held up by this
    }
    ask();
    timer = setInterval(ask, o.every || 30000);
    try { if (d && d.addEventListener) d.addEventListener("visibilitychange", function () { if (onScreen()) ask(); }); } catch (e) {}
    return { ask: ask, stop: stop, endedFor: function () { return endedFor; } };
  }
  root.VPUnclaimed = { words: words, paint: paint, start: start };
})(window);
