/* ============================================================================
   THE ROBOT CHECK ON THE "TALK TO US" FORM (26 Nov 2026, INBOX 809). Loaded by the home page and the offer page.

   Two things ride along with the /contact post, and neither changes what a person sees or does:
     - the honeypot: input[name=ct_hp_x7] in the form, off screen, which only a script fills in
     - a Cloudflare Turnstile token, asked for the first time somebody touches the form, with the
       key the Worker hands out (GET /help/config, the same key and switch as the help forms).
       appearance "interaction-only": nothing shows unless Cloudflare wants a tick.

   FAIL OPEN. If the key is not set, the Turnstile script is blocked or offline, or no token has come back
   by the time they press Send, the enquiry is posted anyway with an empty token. The Worker lets it through
   and marks it [unverified] for us. A lost enquiry is worse than one more for the limits to catch.

   The page's own send code is not touched: this wraps the page's fetch for POST /contact only and adds the
   two fields to the JSON body. Every other request goes through exactly as it was.
   House rules: no em dashes.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  if (!doc || !doc.getElementById || typeof root.fetch !== "function") return;
  var form = doc.getElementById("ct-form");
  if (!form) return;
  var realFetch = root.fetch;
  var API = root.VP_SUBSCRIBE_API || "https://api.venueplay.com.au";
  var ts = { id: null, asked: false, failed: false };

  function sitekey() {
    return realFetch.call(root, API + "/help/config").then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return (j && j.turnstile) || null; }).catch(function () { return null; });
  }
  function loadScript() {
    if (root.turnstile) return Promise.resolve(root.turnstile);
    return new Promise(function (res) {
      try {
        var sc = doc.createElement("script"); sc.async = true;
        sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        sc.onload = function () { res(root.turnstile || null); }; sc.onerror = function () { res(null); };
        doc.head.appendChild(sc);
      } catch (e) { res(null); }
    });
  }
  function ask() {
    if (ts.asked) return; ts.asked = true;
    try {
      var box = form.querySelector("[data-ct-ts]"); if (!box) return;
      sitekey().then(function (key) {
        if (!key) return;
        return loadScript().then(function (T) {
          if (!T) { ts.failed = true; return; }
          try { ts.id = T.render(box, { sitekey: key, appearance: "interaction-only", theme: "dark", action: "contact" }); } catch (e) { ts.failed = true; }
        });
      }).catch(function () {});
    } catch (e) {}
  }
  ["focusin", "input"].forEach(function (ev) { try { form.addEventListener(ev, ask); } catch (e) {} });

  function token() {
    try { if (root.turnstile && ts.id !== null) return root.turnstile.getResponse(ts.id) || ""; } catch (e) {}
    return "";
  }
  /* If the widget is there but has not answered yet, give it a moment (about 2 seconds), then go without. */
  function whenToken(done, tries) {
    var t = token();
    if (t || ts.id === null || tries >= 8 || typeof root.setTimeout !== "function") return done(t);
    root.setTimeout(function () { whenToken(done, tries + 1); }, 250);
  }
  function isContactPost(url, o) {
    return /\/contact(\?|$)/.test(String(url)) && o && String(o.method || "GET").toUpperCase() === "POST" && typeof o.body === "string";
  }

  root.fetch = function (url, o) {
    var self = this, args = arguments;
    if (!isContactPost(url, o)) return realFetch.apply(root, args);
    var obj;
    try { obj = JSON.parse(o.body); } catch (e) { return realFetch.apply(root, args); }
    if (!obj || typeof obj !== "object") return realFetch.apply(root, args);
    return new Promise(function (resolve, reject) {
      whenToken(function (tok) {
        try {
          var hp = form.querySelector('input[name="ct_hp_x7"]');
          obj.ct_hp_x7 = String((hp && hp.value) || "");
          obj.turnstile = tok;
          var o2 = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) o2[k] = o[k];
          o2.body = JSON.stringify(obj);
          var p = realFetch.call(root, url, o2);
          var spent = !!tok;
          function again() { try { if (ts.id !== null && root.turnstile && root.turnstile.reset) root.turnstile.reset(ts.id); } catch (e) {} }
          p.then(function (r) {
            if (spent && r && r.ok === false) again();   /* any failed answer: the one-time token may be spent, ask for a fresh one */
            resolve(r);
          }, function (e) { if (spent) again(); reject(e); });
        } catch (e) { realFetch.apply(root, args).then(resolve, reject); }
      }, 0);
    });
  };
})(window);
