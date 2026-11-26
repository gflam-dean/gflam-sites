/* vp-trynow.js -- THE "TRY IT NOW" BUTTON ON THE GAME PICKER (INBOX 850, "First game in 60 seconds", 26 Nov 2026).

   A new venue that has never run a real game, and has not played the demo on this device, sees one big button above
   the games: it goes to the guided demo (/app/try.html), which plays a 5-question trivia round on the venue's own
   screen. Everyone else sees nothing, and the picker's own tiles are not touched.

   Who: an owner or manager of a venue that is not suspended, never HQ (View as: it would start a demo on a venue
   that is not theirs), never a host login. Gone for good once ANY real game has run (the venue row's
   last_trivia_at / last_musical_at, or any non-demo vp_sessions row, which is how bingo and raffles leave a mark),
   or once the demo has been played here (vpDemoPlayed-<venue id>, set by try.html). A read that fails shows
   nothing: a venue's console is never changed by a read that did not work.

   This file only READS. It stores nothing, sends nothing, and the link is one fixed address (no number, no name).
   Plain ES5. Tested by tools/test-first60-850-1-trynow.js. No em dashes. */
(function (root) {
  "use strict";
  var URL_ = "/app/try.html?mode=player&n=1&auto=1";
  function lsGet(storage, k) { try { return storage && storage.getItem(k); } catch (e) { return null; } }
  /* The checks that need no database. */
  function wants(ctx, storage) {
    var v = ctx && ctx.venue;
    if (!v || !v.id || v.status === "suspended" || ctx.isAdmin) return false;
    if (!(ctx.role === "owner" || ctx.role === "manager")) return false;
    if (v.last_trivia_at || v.last_musical_at) return false;
    if (lsGet(storage || root.localStorage, "vpDemoPlayed-" + v.id) === "1") return false;
    return true;
  }
  /* Resolves true or false, never rejects. */
  function check(ctx, client, storage) {
    if (!wants(ctx, storage)) return Promise.resolve(false);
    if (!client || typeof client.from !== "function") return Promise.resolve(false);
    try {
      return Promise.resolve(client.from("vp_sessions").select("id").eq("venue_id", ctx.venue.id).neq("is_demo", true).limit(1)).then(function (r) {
        return !!(r && !r.error && Array.isArray(r.data) && r.data.length === 0);
      }, function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }
  /* Show the hidden block once the check says yes. One check a page load, whatever calls this. */
  var _asked = {};
  function mount(ctx, opts) {
    opts = opts || {};
    var doc = opts.doc || root.document, el = doc && doc.getElementById && doc.getElementById("tryNow");
    if (!el || !ctx || !ctx.venue || !ctx.venue.id) return Promise.resolve(false);
    var id = ctx.venue.id;
    if (_asked[id]) return _asked[id];
    _asked[id] = check(ctx, opts.client, opts.storage).then(function (yes) { if (yes) el.hidden = false; return yes; });
    return _asked[id];
  }
  root.VPTryNow = { URL: URL_, wants: wants, check: check, mount: mount };
})(typeof window !== "undefined" ? window : this);
