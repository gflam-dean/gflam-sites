/* THE SAME-TAB NOTE: NO SECOND TAP IN THE TAB THAT JUST PASSED THE TEXT CODE (taps audit, 18 Nov 2026, cut 2:
   "never ask them to prove who they are twice").

   ONE COPY, HERE. The offer page's code step (/app/vp-start.js) and the quick game's code step
   (/app/vp-quick.js; rebuilt on today's code 1 Dec 2026, Jobs row 486) WRITE the note and the go page
   (/app/vp-oneclick.js) READS it; all three call this file, so the key, the token shape and the 10 minutes can never
   drift apart (security review 18 Nov 2026: two copies, and a reader that silently refuses a note the writer
   widened, brings the second tap back). Every page that loads either script loads this one first
   (tools/shared-scripts-loaded.test.py fails if one does not).

   The note is { t, exp } in sessionStorage: the go link's token and an expiry at most 10 minutes out. It is read
   once and removed whatever it says, and it is honoured only for that SAME token inside its 10 minutes. It is a
   UX hint, never a credential: it only presses a button the holder of the token could press anyway, it must
   never be read server-side, and it must never be used to skip the token. The Worker still checks the token
   (one-time, bound to its login and venue). sessionStorage is per tab, so an emailed link, a NEW tab, another
   device or a mail scanner's browser has no note, and the tap that keeps scanners out stays for them. One exception
   (review of row 486, SHOULD 1): Chrome and Safari COPY sessionStorage into a Duplicate tab and into a tab opened
   from this one, so such a tab can hold a copy. That is the same person and the same one-time token: the first tab
   to open the link goes on, the Worker refuses the second and it shows "used" (tools/test-one-click-signin.js). */
(function (root) {
  "use strict";
  var KEY = "vpGoSameTab";
  var MAX_MS = 10 * 60 * 1000;
  var TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

  /* The tab that passed the text code leaves this for the go link the Worker handed back. */
  function arm(ss, goUrl, now) {
    var m = /\/app\/go#t=([A-Za-z0-9_-]{43})(?:&|$)/.exec(String(goUrl || ""));
    if (!m || !ss) return false;
    try { ss.setItem(KEY, JSON.stringify({ t: m[1], exp: (now || Date.now()) + MAX_MS })); return true; } catch (e) { return false; }
  }
  /* True only for THIS token, inside its 10 minutes. Removed on every read, so it never works twice. */
  function consume(ss, t, now) {
    var raw = null;
    try { raw = ss.getItem(KEY); ss.removeItem(KEY); } catch (e) { return false; }
    if (!raw || !t || !TOKEN_RE.test(t)) return false;
    var n;
    try { n = JSON.parse(raw); } catch (e) { return false; }
    now = now || Date.now();
    var exp = n && Number(n.exp);
    return !!n && n.t === t && isFinite(exp) && exp > now && exp - now <= MAX_MS;
  }

  root.VPSameTab = { arm: arm, consume: consume, KEY: KEY, MAX_MS: MAX_MS };
})(typeof window !== "undefined" ? window : this);
