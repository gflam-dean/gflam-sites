/* vp-host-signup.js -- THE HOST SIGN-UP PAGE (INBOX 854/973, 30 Nov 2026; builds/host-signup-design-30nov.md). The page is
   /host-signup (venueplay/host-signup.html). Name, mobile, trivia business name, email, the text code, then the billing Worker
   makes the host account (/host-signup/begin, /host-signup/verify, /host-signup/resend). The Worker answers "not switched on"
   until its HOST_SIGNUP setting is on, and the page shows those words as they come. Hosts sign in by MOBILE: the done screen
   opens the text-code sign-in with their number filled in (no token in any link). Nothing is stored in the browser.
   No em dashes, lowercase venueplay. */
(function (root) {
  "use strict";
  var doc = root.document;
  var API = root.VP_START_API || "https://api.venueplay.com.au";
  var WORDS = {
    blip: "We couldn’t reach venueplay just then. Check your connection and press the button again.",
    resent: "We’ve sent a new code. It can take a minute to arrive.",
    later: "We can’t send a code just now. Please try again later.",
    resendLater: "No new code just now. Try later, or change your details to start again.",   // fix round 3; copy: Dean
    six: "Type the 6 numbers from the text.",
    name: "Enter your name.",
    mobile: "Enter your mobile (04...). We text your code to it.",
    business: "Enter your trivia business name. Your own name is fine.",
    email: "Enter your email.",
    already: "You already have a host account. Sign in with your mobile."
  };
  var STEPS = ["hForm", "hCode", "hMade", "hHeld"];
  var S = { id: null, mobile: "", busy: false, ts: null, tsId: null, spent: "", resending: false, resentAt: 0 };
  function $(id) { return doc.getElementById(id); }
  function val(id) { var e = $(id); return e ? String(e.value || "").trim() : ""; }
  function err(id, t) { var e = $(id); if (!e) return; e.textContent = t || ""; if (e.classList) { if (t) e.classList.add("show"); else e.classList.remove("show"); } }
  function show(id) {
    STEPS.forEach(function (x) { var e = $(x); if (e) e.hidden = x !== id; });
    var h = doc.querySelector(".sec-head"); if (h) h.hidden = id !== "hForm";
  }
  function post(path, body) {
    return root.fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j = j || {}; j._status = r.status; return j; }); });
  }
  function busy(btn, on, label) { S.busy = on; if (btn) { btn.disabled = on; if (label) btn.textContent = label; } }
  /* Where "Open venueplay" goes: the text-code sign-in, their mobile filled in. Digits only, from what they typed. */
  function signinUrl(mobile) {
    var d = String(mobile || "").replace(/\D/g, "");
    if (/^614\d{8}$/.test(d)) d = "0" + d.slice(2);
    return /^04\d{8}$/.test(d) ? "/app/?signin=sms#m=" + d : "/app/?signin=sms";
  }
  /* Only our own sign-in page, whatever a reply says. */
  function safeUrl(u, mobile) { return (typeof u === "string" && /^\/app\/\?signin=sms(#m=\d{10})?$/.test(u)) ? u : signinUrl(mobile); }

  /* Cloudflare Turnstile, only when the Worker has a site key (the help desk's own switch) */
  function turnstile() {
    var box = $("hTs"); if (!box) return;
    root.fetch(API + "/help/config?brand=venueplay").then(function (r) { return r.json(); }).then(function (j) {
      var key = j && j.turnstile; if (!key) return;
      var sc = doc.createElement("script"); sc.async = true; sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      sc.onload = function () { if (!root.turnstile) return; S.ts = root.turnstile; try { S.tsId = S.ts.render(box, { sitekey: key, appearance: "interaction-only", theme: "dark", action: "host_signup" }); } catch (e) {} };
      doc.head.appendChild(sc);
    }).catch(function () {});
  }
  function tsToken() { try { return S.ts && S.tsId != null ? (S.ts.getResponse(S.tsId) || "") : ""; } catch (e) { return ""; } }
  /* A bot-check token works ONCE (Cloudflare answers a second use as a duplicate). So the widget is reset after EVERY begin that
     used it, passed or failed, and "change your details" resets it again if the token it holds is still the spent one: the next
     press then sends a fresh token, never the 403 "let the check finish" with no box to see (review 30 Nov, fix round 3 MUST). */
  function tsReset() { try { if (S.ts && S.tsId != null) S.ts.reset(S.tsId); } catch (e) {} }
  function src() { var m = /[?&]src=(hosts|website|cold_email|coaster)(?:&|$)/.exec(root.location && root.location.search || ""); return m ? m[1] : "hosts"; }

  /* ---- step 1: the four boxes ---- */
  function begin(ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (S.busy) return;
    var d = { name: val("hName"), mobile: val("hMobile"), business: val("hBusiness"), email: val("hEmail") };
    var miss = !d.name ? ["hName", WORDS.name]
      : !/^[0-9 +()-]{8,20}$/.test(d.mobile) ? ["hMobile", WORDS.mobile]
      : !d.business ? ["hBusiness", WORDS.business]
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) ? ["hEmail", WORDS.email] : null;
    if (miss) { err("hErr", miss[1]); var m = $(miss[0]); if (m && m.focus) m.focus(); return; }
    err("hErr", "");
    var body = { name: d.name, mobile: d.mobile, business: d.business, email: d.email, src: src(), website: val("hWeb"), turnstile: tsToken() };
    var btn = $("hGo"); busy(btn, true, "Sending your code...");
    S.spent = body.turnstile;
    return post("/host-signup/begin", body).then(function (j) {
      busy(btn, false, "Text me my code");
      if (j.ok && j.start_id) {
        tsReset();   // the token is spent: a fresh one is ready while they type the code, for "change your details"
        S.id = j.start_id; S.mobile = d.mobile;
        $("hEnd").textContent = String(d.mobile).replace(/\D/g, "").slice(-3);
        clearCode(); show("hCode"); var c = $("hc1"); if (c && c.focus) c.focus();
        return;
      }
      err("hErr", j.error || WORDS.blip);
      if (j.field) { var f = $(({ name: "hName", mobile: "hMobile", business: "hBusiness", email: "hEmail" })[j.field] || "hName"); if (f && f.focus) f.focus(); }
      tsReset();
    }, function () { busy(btn, false, "Text me my code"); err("hErr", WORDS.blip); tsReset(); });
  }

  /* ---- step 2: the code ---- */
  function boxes() { var a = []; for (var i = 1; i <= 6; i++) a.push($("hc" + i)); return a; }
  function clearCode() { boxes().forEach(function (b) { b.value = ""; }); err("hCerr", ""); }
  function code() { return boxes().map(function (b) { return String(b.value || "").replace(/\D/g, "").slice(0, 1); }).join(""); }
  function spread(from, digits) {
    var bs = boxes(), i = from;
    for (var k = 0; k < digits.length && i < 6; k++, i++) bs[i].value = digits[k];
    var next = bs[Math.min(i, 5)]; if (next && next.focus) next.focus();
    if (code().length === 6) return check();
  }
  function wireBoxes() {
    var bs = boxes();
    bs.forEach(function (b, i) {
      b.addEventListener("input", function () {
        var dg = String(b.value || "").replace(/\D/g, "");
        if (dg.length > 1) { b.value = ""; spread(i, dg); return; }   // autofill or a paste: the whole code
        b.value = dg; if (dg && i < 5 && bs[i + 1].focus) bs[i + 1].focus();
        if (code().length === 6) check();
      });
      b.addEventListener("keydown", function (e) { if (e.key === "Backspace" && !b.value && i > 0) { bs[i - 1].focus(); bs[i - 1].value = ""; e.preventDefault(); } });
    });
  }
  function check(ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (S.busy) return;
    var c = code();
    if (c.length !== 6) { err("hCerr", WORDS.six); return; }
    err("hCerr", "");
    var btn = $("hCheck"); busy(btn, true, "Checking...");
    return post("/host-signup/verify", { start_id: S.id, code: c }).then(function (j) {
      busy(btn, false, "Check my code");
      if (j.ok && (j.outcome === "made" || j.outcome === "already")) return made(j);
      if (j.ok) { var h = $("hHeldWords"); if (h) h.textContent = j.message || h.textContent; show("hHeld"); return; }
      if (j.gone || j._status === 400) { clearCode(); var f = $("hc1"); if (f && f.focus) f.focus(); }
      err("hCerr", j.error || WORDS.blip);
    }, function () { busy(btn, false, "Check my code"); err("hCerr", WORDS.blip); });
  }
  function resend() {
    if (!S.id || S.resending || (S.resentAt && Date.now() - S.resentAt < 20000)) return;
    S.resending = true; S.resentAt = Date.now();
    // "We've sent a new code" ONLY when the answer hands back a new start (a code really went); the quiet ok means nothing went.
    return post("/host-signup/resend", { start_id: S.id }).then(function (j) {
      S.resending = false;
      if (j && typeof j.start_id === "string" && j.start_id) { S.id = j.start_id; clearCode(); err("hCerr", WORDS.resent); return; }
      err("hCerr", (j && j.off && j.error) || WORDS.resendLater);
    },
      function () { S.resending = false; S.resentAt = 0; err("hCerr", WORDS.blip); });
  }

  /* ---- the host account is made (or was there already): one button to the text-code sign-in ---- */
  function made(j) {
    var open = $("hOpen"); if (open) open.setAttribute("href", safeUrl(j.signin_url, S.mobile));
    if (j.outcome === "already") { var w = $("hMadeWords"); if (w) w.textContent = WORDS.already; }
    show("hMade");
  }

  function mount() {
    $("hForm").addEventListener("submit", begin);
    $("hCode").addEventListener("submit", check);
    wireBoxes();
    $("hResend").addEventListener("click", resend);
    $("hChange").addEventListener("click", function () { S.id = null; if (S.spent && tsToken() === S.spent) tsReset(); show("hForm"); var n = $("hMobile"); if (n && n.focus) n.focus(); });
    turnstile();
  }
  root.VPHostSignup = { begin: begin, check: check, resend: resend, signinUrl: signinUrl, safeUrl: safeUrl, WORDS: WORDS, _state: S };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mount); else mount();
})(this);
