/* A HOST'S WAY IN (30 Nov 2026, claims audit S-6 and E2-4; builds/row-host-way-in-30nov.md).
   The host page (/app/host-plan.html) was linked from nowhere, and a host who signed in with no venue yet was told
   "This login is not linked to a venue yet. Ask your venue owner...". This file answers one question, "is this login a
   host account?", the same way the host page itself does: it asks the API Worker's POST /host-plan/me.

   OFF UNLESS VPH_HOST_PLAN IS EXACTLY '1' ON THE API WORKER. While it is off, /host-plan/me answers 404 before anything
   is read, so every answer here is "not a host" and every page that uses this file shows exactly what it showed before.
   Only a 200 with ok and a host account that is setting up (pending), live (active) or paused counts as a host. A
   closed host (403), a login with no host account (403), a signed-out page (401), a fault (5xx), a network error, an
   answer that is not JSON or a reply slower than the wait all count as "not a host": never a guess, never an error shown.

   The rules (one place):
     - a signed-in login with NO venue that is a host goes to the host page instead of the "not linked" screen;
     - a login with a venue keeps its venue landing (the console) whatever else it is;
     - the console shows a "Host plan" button only where its Account button is hidden (the login is a host at the
       venue it is on), and the Account page shows a "See your host plan" line for an owner or manager who is a host. */
(function (root) {
  var API = "https://api.venueplay.com.au";
  var PAGE = "/app/host-plan.html";
  var WAIT = 4000;   // ms; a slow answer is "not a host", so nobody waits longer than this for the old screen
  var HOST = { pending: 1, active: 1, paused: 1 };

  /* The whole rule, on what the Worker said. */
  function isHost(status, j) {
    return status === 200 && !!j && j.ok === true && !!j.host && typeof j.host.status === "string" && HOST[j.host.status] === 1;
  }

  function tokenOf(client) {
    try {
      return Promise.resolve(client.auth.getSession()).then(function (r) {
        return (r && r.data && r.data.session && r.data.session.access_token) || null;
      }, function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  /* -> Promise<{ host: true|false, status: "pending"|"active"|"paused"|"" }>. Never rejects. */
  function ask(client, opts) {
    opts = opts || {};
    var wait = typeof opts.wait === "number" ? opts.wait : WAIT;
    var f = opts.fetch || root.fetch, timer = opts.setTimeout || root.setTimeout;
    var NO = { host: false, status: "" };
    var asked = tokenOf(client).then(function (tok) {
      if (!tok || typeof f !== "function") return NO;
      return Promise.resolve(f(API + "/host-plan/me", { method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tok }, body: "{}" }))
        .then(function (r) {
          var st = r && r.status;
          if (st !== 200) return NO;
          return Promise.resolve(r.json()).then(function (j) { return isHost(st, j) ? { host: true, status: j.host.status } : NO; }, function () { return NO; });
        });
    }).then(null, function () { return NO; });
    if (typeof timer !== "function" || !(wait > 0)) return asked;
    return new Promise(function (done) {
      var over = false;
      timer(function () { if (!over) { over = true; done(NO); } }, wait);
      asked.then(function (a) { if (!over) { over = true; done(a); } });
    });
  }

  /* The signed-in, no-venue screen: a host goes to the host page, everyone else sees the old screen, unchanged.
     o = { client, show: function(){ the old screen }, open: function(href){ go there } } */
  function landing(o) {
    return ask(o.client, o).then(function (a) {
      if (a.host) o.open(PAGE); else o.show();
      return a;
    });
  }

  /* Show one element (a button or a line) only for a host. It starts hidden in the markup, so with the switch off
     nothing is ever drawn. o.show(el) does the showing (the console uses style.display, the Account page hidden). */
  function reveal(el, client, o) {
    o = o || {};
    if (!el) return Promise.resolve({ host: false, status: "" });
    return ask(client, o).then(function (a) {
      if (a.host) { if (o.show) o.show(el); else el.hidden = false; }
      return a;
    });
  }

  root.VPHostWay = { isHost: isHost, ask: ask, landing: landing, reveal: reveal, PAGE: PAGE, API: API, WAIT: WAIT };
})(typeof window !== "undefined" ? window : this);
