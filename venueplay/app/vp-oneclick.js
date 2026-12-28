/* "OPEN YOUR VENUEPLAY": the one-time sign-in link in the prospect welcome (/app/go#t=...).
   Dean, 28 Oct 2026: "Can we do a link to click that automatically goes to that page so there's no
   signing in with an email to confuse them why they then get a text?"

   The token arrives in the FRAGMENT, which no browser sends to a server, and is wiped from the
   address bar before anything else happens. One tap posts it to the billing Worker
   (POST /auth/one-click), which marks the link used in one conditional update and hands back a
   Supabase magic-link hash for that login; verifyOtp turns it into a session on this device, the
   same session an email code makes. Then the console opens, signed in, for their venue.

   WHY A TAP AND NOT ON PAGE LOAD. Mail scanners (Microsoft Safe Links among them, and many venues
   are on Microsoft mail) open links in a real browser before the person does. Signing in on load
   would let the scanner use the one-time link, and it would be the scanner's browser that ended up
   signed in to the venue. A scanner opens the page; it does not tap the button.

   THE 4 HOUR SIGN-OUT STILL APPLIES (compliance: opt-in player data sits behind this login). A
   sign-in here starts the shift clock exactly as a typed code does (vpShiftStart), and
   vp-session.js enforces it on every page from then on.

   AFTER THE TAP (Dean, 29 Oct 2026: "it's got to be phone number"): the console's first screen asks
   their name and mobile (vp-about-you.js), and from then on they sign in with a text code. Nothing
   here records "email" as this device's way in any more; the old key is cleared.

   A NETWORK DROP OR A SERVER WOBBLE is not one of these (A9 S3, 28 Dec 2026): the button stays and says
   tap again. A link that will not open (used, expired, unknown, removed from the venue) ends
   on THIS page, never on an email form: "That sign-in link has already been used or has expired",
   with "Sign in with my mobile" as the pink button (Dean, 3 Nov 2026: a text code to the mobile, never
   email by default) and "Send me a new link" as the quiet second one (POST /auth/one-click/resend, the old
   token and the address it went to; the Worker sends to the login's own email and answers the same whether
   or not anything exists). Never an error code. */
(function (root) {
  "use strict";
  var API = "https://api.venueplay.com.au";
  var SUPA_URL = "https://ijkzgmdtwtgfkedqspxm.supabase.co";
  var SUPA_ANON = "sb_publishable_9v83FWCSt7Di-jkgTvsMJQ_f6lJPovb";
  var METHOD_KEY = "vpSignInWith";      // RETIRED 29 Oct 2026: it made the sign-in page open on email. Cleared, never written.
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function parse(hash) {
    var out = { t: "", e: "" };
    String(hash || "").replace(/^#/, "").split("&").forEach(function (kv) {
      var i = kv.indexOf("="); if (i < 0) return;
      var k = kv.slice(0, i), v = "";
      try { v = decodeURIComponent(kv.slice(i + 1)); } catch (e) { v = ""; }
      if (k === "t" && /^[A-Za-z0-9_-]{43}$/.test(v)) out.t = v;
      if (k === "e" && EMAIL_RE.test(v) && v.length <= 200) out.e = v.toLowerCase();
    });
    return out;
  }

  function start(w) {
    var doc = w.document, ls = w.localStorage;
    function $(id) { return doc.getElementById(id); }
    var got = parse(w.location.hash);
    // Out of the address bar, the history and any screenshot before anything else happens.
    try { w.history.replaceState(null, "", "/app/go"); } catch (e) {}

    /* A VENUE IS NEVER SENT TO HQ (Dean, 29 Oct 2026). This link is a venue's, but the browser that
       opens it may already hold somebody else's session, and an HQ admin's sent /app/ straight on to
       HQ. Whatever session this device had is dropped (this device only) before anything else, so
       the only way on from here is the venue's own sign-in. */
    var client = null;
    function sb() { if (!client) client = w.supabase.createClient(SUPA_URL, SUPA_ANON); return client; }
    function leaveOtherSession() {
      try {
        var p = sb().auth.signOut({ scope: "local" });
        return (p && p.then) ? p.then(function () {}, function () {}) : Promise.resolve();
      } catch (e) { return Promise.resolve(); }
    }
    try { ls.removeItem(METHOD_KEY); } catch (e) {}

    /* THE LINK IS SPENT: say so, and offer a new one. The session this device had is dropped first
       (as before), so "Sign in with my mobile" can never land an HQ session in HQ. */
    var goneShown = false;
    function showGone() {
      if (goneShown) return Promise.resolve();
      goneShown = true;
      return leaveOtherSession().then(function () {
        $("goReady").hidden = true; $("goGone").hidden = false;
        if (!got.t) {
          $("goneTitle").textContent = "Let's get you in";
          $("goneSub").textContent = "Sign in with a text code to your mobile.";   // phone first, always (Dean, 3 Nov 2026)
          $("resendBtn").textContent = "Send me a sign-in link";
        }
        if (!got.t && !got.e) {
          $("resendBtn").hidden = true;
          $("goneNote").textContent = "No mobile on your login yet? Email support@venueplay.com.au and we will get you in.";
        }
      });
    }
    function resend() {
      var rb = $("resendBtn"), rm = $("resendMsg");
      if (rb.disabled) return Promise.resolve(null);
      rb.disabled = true; rb.textContent = "Sending..."; rm.className = "okmsg"; rm.textContent = "";
      return w.fetch(API + "/auth/one-click/resend", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ t: got.t || undefined, e: got.e || undefined }) })
        .then(function (res) {
          if (res.status === 429) {
            rb.disabled = false; rb.textContent = got.t ? "Send me a new link" : "Send me a sign-in link";
            rm.className = "okmsg warn"; rm.textContent = "Too many tries just now. Wait a few minutes, then tap again.";
            return "busy";
          }
          return res.json().catch(function () { return {}; }).then(function (d) {
            rb.hidden = true;
            /* THE 90 DAYS ARE OVER (Dean, 4 Nov 2026; 90 since 10 Nov): no link by itself. Say so plainly, and that we will be in touch;
               the Worker has opened a sales ticket for Dean to choose. Only the holder of that venue's own link sees this. */
            if (d && d.ended) {
              rm.textContent = "That sign-in link has ended. We have let the venueplay team know and we will be in touch to get you going. Prefer to write? Email support@venueplay.com.au.";
              return "ended";
            }
            // One answer whatever happened, so this page never says whether an address has a login.
            rm.textContent = "Done. If " + (got.e ? got.e : "that address") + " is on a venueplay login, a new link is on its way. It can take a minute, so check your junk folder too.";
            return "sent";
          });
        })
        .catch(function () {
          rb.disabled = false; rb.textContent = got.t ? "Send me a new link" : "Send me a sign-in link";
          rm.className = "okmsg warn"; rm.textContent = "We could not reach venueplay. Check your connection and try again.";
          return "offline";
        });
    }
    $("resendBtn").addEventListener("click", resend);
    /* No token in this link: a same-tab note left here can never be used, so spend it now (review of row 486,
       SHOULD 4, 7 Dec 2026). consume() removes the note on every read and is false for an empty token. */
    if (!got.t) {
      try { if (w.VPSameTab) w.VPSameTab.consume(w.sessionStorage, ""); } catch (e) {}
      showGone(); return "no-token";
    }

    var btn = $("goBtn"), msg = $("goMsg");
    var busy = false;
    var held = null;   // the Worker's answer, kept if the sign-in step itself drops: the link may already be spent
    function tapAgain(words) {
      busy = false; btn.disabled = false; btn.textContent = "Open my venueplay";
      msg.textContent = words || "We couldn't reach venueplay just then. Tap again.";
    }
    function signIn() {
      var wasHeld = !!held;
      return (held ? Promise.resolve(held) : w.fetch(API + "/auth/one-click", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ t: got.t }) })
        .then(function (res) {
          if (res.status === 429) { return { busy: true }; }
          if (res.status >= 500) { return { blip: true }; }
          return res.json().catch(function () { return { blip: true }; });
        }))
        .then(function (d) {
          if (d && d.busy) { tapAgain("Too many tries just now. Wait a few minutes, then tap again."); return null; }
          if (d && d.blip) { tapAgain(); return null; }
          if (!d || d.ok !== true || !d.token_hash) { showGone(); return null; }
          held = d;
          return leaveOtherSession().then(function () { return sb().auth.verifyOtp({ token_hash: d.token_hash, type: d.type === "email" ? "email" : "magiclink" })
            .then(function (r) {
              var er = r && r.error;
              if (er && (er.name === "AuthRetryableFetchError" || er.status === 0 || er.status >= 500 || er.status === 429)) { tapAgain(); return; }
              if (!r || r.error || !r.data || !r.data.session) {
                held = null;
                /* A HELD HASH REFUSED (28 Dec 2026): Auth took it and the answer was lost. The emailed link is still good while
                   their details are not in, so post it once more; the Worker says if it really is spent. */
                if (wasHeld) return signIn();
                showGone(); return;
              }
              try { ls.setItem("vpShiftStart", String(Date.now())); } catch (e) {}   // a fresh 4h shift starts now
              try { if (d.venue_id) ls.setItem("vpCurrentVenue", String(d.venue_id)); ls.removeItem("vpVenuePick"); } catch (e) {}
              /* The try-it demo, if they chose it on the done screen in the last 30 minutes (/app/vp-try-slot.js);
                 otherwise the console, as always. Only two fixed addresses can come out of it. */
              w.location.replace((w.VPTrySlot && w.VPTrySlot.nextAfterSignIn) ? w.VPTrySlot.nextAfterSignIn(ls) : "/app/");
            });
          });
        });
    }
    btn.addEventListener("click", function () {
      if (busy) return;   // one request per tap; the Worker refuses a second use anyway
      busy = true; btn.disabled = true; btn.textContent = "Opening..."; msg.textContent = "";
      signIn()
        .catch(function () { tapAgain(); });
    });
    /* NO SECOND TAP IN THE TAB THAT JUST PASSED THE TEXT CODE (taps audit cut 2; Jobs row 486, rebuilt 1 Dec 2026).
       The offer page (vp-start.js) and the quick game (vp-quick.js) get this page's link straight back from the
       Worker's /start/verify answer, not from an email, and leave a same-tab note for that one token (at most 10
       minutes, read once: /app/vp-sametab.js, the one copy). Only then does the button press itself; it runs the
       SAME click above, so the Worker still checks the token, the 4 hour shift starts the same way, and any refusal
       ends on the same friendly page. No note (an emailed link, a mail scanner, a new tab or another device), a note for
       another token, a run-out note, no vp-sametab.js, or any error: the tap stays, exactly as before. A Duplicate tab
       may hold a COPY of the note (vp-sametab.js): the Worker spends the token once, so only one tab signs in. */
    var ss = null, ST = w.VPSameTab;
    try { ss = w.sessionStorage; } catch (e) { ss = null; }
    try { if (ss && ST && ST.consume(ss, got.t)) { btn.click(); return "same-tab"; } } catch (e) {}
    return "ready";
  }

  root.VPOneClick = { start: start, parse: parse, METHOD_KEY: METHOD_KEY };
})(typeof window !== "undefined" ? window : this);
