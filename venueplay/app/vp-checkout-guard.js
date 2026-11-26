/* ============================================================================
   THE ROBOT CHECK ON THE SIGN-UP FORM (26 Nov 2026, INBOX 848). Loaded by the home page and the offer page, which both start a
   payment by POSTing to /checkout.

   Two things ride along with that post, and neither adds a tap or changes what a person sees:
     - a hidden field (co_hp_k3), off screen, which only a script fills in
     - a Cloudflare Turnstile token, asked for the first time somebody touches the form, with the key the Worker hands out
       (GET /help/config, the same key and switch as the help forms and the contact form). appearance "interaction-only":
       nothing shows unless Cloudflare wants a tick, so the form keeps its size.

   FAIL OPEN. This starts a payment, and a customer is never turned away by our own check. If the key is not set, the Turnstile
   script is blocked or offline, or no token has come back by the time they press the button, the post goes anyway with an empty
   token. The Worker lets it through and logs it as unverified. The per-network limit stands behind that.

   The page's own sign-up code is not touched: this wraps the page's fetch for POST /checkout only and adds the two fields to the
   JSON body. Every other request goes through exactly as it was.
   House rules: no em dashes.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  if (!doc || !doc.getElementById || typeof root.fetch !== "function") return;
  var form = doc.getElementById("vp-form");
  var btn = doc.getElementById("vp-submit");
  if (!form || !btn) return;
  var realFetch = root.fetch;
  var API = root.VP_SUBSCRIBE_API || "https://api.venueplay.com.au";
  var ts = { id: null, asked: false };
  var box = null, hp = null;

  try {
    box = doc.createElement("div"); box.id = "vp-co-ts"; box.setAttribute("data-co-ts", "");
    hp = doc.createElement("input");
    hp.type = "text"; hp.name = "co_hp_k3"; hp.id = "vp-co-hp-k3"; hp.tabIndex = -1; hp.value = "";
    hp.setAttribute("autocomplete", "off"); hp.setAttribute("aria-hidden", "true");
    hp.setAttribute("data-1p-ignore", "true"); hp.setAttribute("data-lpignore", "true"); hp.setAttribute("data-bwignore", "true"); hp.setAttribute("data-form-type", "other");
    hp.style.cssText = "position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden";
    if (btn.parentNode) { btn.parentNode.insertBefore(box, btn); btn.parentNode.insertBefore(hp, btn); }
  } catch (e) { box = null; hp = null; }

  function sitekey() {
    return realFetch.call(root, API + "/help/config").then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return (j && j.turnstile) || null; }).catch(function () { return null; });
  }
  function loadScript() {
    if (root.turnstile) return Promise.resolve(root.turnstile);
    return new Promise(function (res) {
      try {
        /* The contact form's guard may have added the Turnstile script already: wait for it (up to about 5 seconds) rather than adding a second one. */
        if (typeof doc.querySelector === "function" && doc.querySelector('script[src*="challenges.cloudflare.com/turnstile"]')) {
          var waited = 0;
          (function poll() {
            if (root.turnstile) return res(root.turnstile);
            if (waited >= 5000 || typeof root.setTimeout !== "function") return res(null);
            waited += 100; root.setTimeout(poll, 100);
          })();
          return;
        }
        var sc = doc.createElement("script"); sc.async = true;
        sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        sc.onload = function () { res(root.turnstile || null); }; sc.onerror = function () { res(null); };
        doc.head.appendChild(sc);
      } catch (e) { res(null); }
    });
  }
  function ask() {
    if (ts.asked || !box) return; ts.asked = true;
    try {
      sitekey().then(function (key) {
        if (!key) return;
        return loadScript().then(function (T) {
          if (!T) return;
          try { ts.id = T.render(box, { sitekey: key, appearance: "interaction-only", theme: "dark", action: "checkout" }); } catch (e) {}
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
  function isCheckoutPost(url, o) {
    return /\/checkout(\?|$)/.test(String(url)) && o && String(o.method || "GET").toUpperCase() === "POST" && typeof o.body === "string";
  }

  root.fetch = function (url, o) {
    var args = arguments;
    if (!isCheckoutPost(url, o)) return realFetch.apply(root, args);
    var obj;
    try { obj = JSON.parse(o.body); } catch (e) { return realFetch.apply(root, args); }
    if (!obj || typeof obj !== "object") return realFetch.apply(root, args);
    return new Promise(function (resolve, reject) {
      whenToken(function (tok) {
        try {
          obj.co_hp_k3 = String((hp && hp.value) || "");
          obj.turnstile = tok;
          var o2 = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) o2[k] = o[k];
          o2.body = JSON.stringify(obj);
          var p = realFetch.call(root, url, o2);
          var spent = !!tok;
          function again() { try { if (ts.id !== null && root.turnstile && root.turnstile.reset) root.turnstile.reset(ts.id); } catch (e) {} }
          p.then(function (r) {
            if (spent && r && r.ok === false) again();   /* a failed answer: the one-time token may be spent, ask for a fresh one */
            resolve(r);
          }, function (e) { if (spent) again(); reject(e); });
        } catch (e) { realFetch.apply(root, args).then(resolve, reject); }
      }, 0);
    });
  };
})(window);
