/* vp-host-signup.js -- THE HOST SIGN-UP PAGE (INBOX 854/973, 30 Nov 2026; builds/host-signup-design-30nov.md). The page is
   /host-signup (venueplay/host-signup.html). Name, mobile, trivia business name, email, the text code, then the billing Worker
   makes the host account (/host-signup/begin, /host-signup/verify, /host-signup/resend). The Worker answers "not switched on"
   until its HOST_SIGNUP setting is on, and the page shows those words as they come.
   ONE CODE, THEN IN (Dean, 12 Dec 2026): when /host-signup/verify hands back a sign-in (vhsSignIn: a one-use magic-link hash,
   in the answer's body, never in a link), this page turns it into a session with Supabase's verifyOtp, exactly as /app/go
   does, starts the 4 hour shift clock (vpShiftStart) and opens the host page: no second code. Supabase's script is loaded
   only once the code step shows (its address is the page's own #hSb, so a test rig can stand in for it). With no sign-in
   in the answer (a venue login with no email, HQ, a replay) or if anything fails, the done screen opens the text-code
   sign-in with the number filled in, and notes the host page as where to land after it (vp-session.js vpAfterSignIn, this
   tab, 30 minutes). The browser keeps only that note, the session and the shift clock: never what they typed. It reads
   the /hosts demo box's name (vpHostName, this tab) to fill the business box.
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
    business: "Enter your name or business name. It is shown on the TV.",
    email: "Enter your email.",
    terms: "Tick the box to agree to the Terms.",   // the Worker's own words (VHS_WORDS.terms, row 719)
    already: "You already have a host account. Sign in with your mobile.",
    inHead: "You\u2019re in",
    inWords: "Opening your host page...",
    signHead: "You\u2019re signed up",
    signWords: "One more step: sign in with your mobile to open your host page. We\u2019ll text you a code."
  };
  var SUPA_URL = "https://ijkzgmdtwtgfkedqspxm.supabase.co";
  var SUPA_ANON = "sb_publishable_9v83FWCSt7Di-jkgTvsMJQ_f6lJPovb";
  var HOST_PAGE = "/app/host-plan.html";
  var TEAM_READ = 4000;
  var IN_WAIT = 12000;   // ms: Supabase's script and verifyOtp together; slower = the text-code sign-in
  var STEPS = ["hForm", "hCode", "hMade", "hHeld"];
  var S = { id: null, mobile: "", busy: false, ts: null, tsId: null, spent: "", resending: false, resentAt: 0, sb: null, late: null };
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
  /* THE TICK (Jobs row 719, main 23 Dec 2026): "Text me my code" is disabled until "I agree to the Terms" is ticked, and
     again if it is unticked; begin() checks it too, and the Worker refuses a start without it. */
  function ticked() { var t = $("hTerms"); return !!(t && t.checked); }
  function syncGo() { var b = $("hGo"); if (b && !S.busy) b.disabled = !ticked(); }
  function busy(btn, on, label) { S.busy = on; if (btn) { btn.disabled = on || (btn.id === "hGo" && !ticked()); if (label) btn.textContent = label; } }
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
    if (!miss && !ticked()) miss = ["hTerms", WORDS.terms];
    if (miss) { err("hErr", miss[1]); var m = $(miss[0]); if (m && m.focus) m.focus(); return; }
    err("hErr", "");
    var body = { name: d.name, mobile: d.mobile, business: d.business, email: d.email, src: src(), website: val("hWeb"), turnstile: tsToken(), terms: true };
    var btn = $("hGo"); busy(btn, true, "Sending your code...");
    S.spent = body.turnstile;
    return post("/host-signup/begin", body).then(function (j) {
      busy(btn, false, "Text me my code");
      if (j.ok && j.start_id) {
        tsReset();   // the token is spent: a fresh one is ready while they type the code, for "change your details"
        S.id = j.start_id; S.mobile = d.mobile;
        $("hEnd").textContent = String(d.mobile).replace(/\D/g, "").slice(-3);
        clearCode(); show("hCode"); var c = $("hc1"); if (c && c.focus) c.focus();
        supa();   // Supabase's script loads while they type the code, so signing in after it is quick
        return;
      }
      err("hErr", j.error || WORDS.blip);
      if (j.field) { var f = $(({ name: "hName", mobile: "hMobile", business: "hBusiness", email: "hEmail", terms: "hTerms" })[j.field] || "hName"); if (f && f.focus) f.focus(); }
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
      /* A start with no tick in it (row 719; one from before the tick shipped): back to the form, to tick and start again. */
      if (j.terms === true) { S.id = null; show("hForm"); syncGo(); err("hErr", j.error || WORDS.terms); var tk = $("hTerms"); if (tk && tk.focus) tk.focus(); return; }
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

  /* ---- Supabase's script, once, from the page's own #hSb (a same-site path only) ---- */
  function supa() {
    if (S.sb) return S.sb;
    S.sb = new Promise(function (done) {
      if (root.supabase && root.supabase.createClient) { done(root.supabase); return; }
      var tag = $("hSb"), src = tag && tag.getAttribute ? String(tag.getAttribute("data-src") || "") : "";
      if (!/^\/[a-z_]/.test(src)) { done(null); return; }
      var sc = doc.createElement("script"); sc.async = true; sc.src = src;
      sc.onload = function () { done(root.supabase && root.supabase.createClient ? root.supabase : null); };
      sc.onerror = function () { done(null); };
      try { doc.head.appendChild(sc); } catch (e) { done(null); }
    });
    return S.sb;
  }
  /* The answer's sign-in, made a session on this device. -> Promise<true|false>, never rejects, never longer than IN_WAIT. */
  function signInHere(si) {
    var t = si && typeof si.token_hash === "string" && /^[A-Za-z0-9_-]{16,256}$/.test(si.token_hash) ? si.token_hash : "";
    if (!t) return Promise.resolve(false);
    var work = supa().then(function (sb) {
      if (!sb) return false;
      var c = sb.createClient(SUPA_URL, SUPA_ANON);
      /* NO SIGN-OUT FIRST (review 12 Dec N2): a session this device already had stays if this one fails; a session that
         works replaces it (Supabase keeps one session per site). */
      return Promise.resolve(c.auth.verifyOtp({ token_hash: t, type: si.type === "email" ? "email" : "magiclink" }))
        .then(function (r) { return !!(r && !r.error && r.data && r.data.session); });
    }).then(null, function () { return false; });
    return new Promise(function (done) {
      var over = false;
      if (typeof root.setTimeout === "function") root.setTimeout(function () { if (!over) { over = true; done(false); } }, IN_WAIT);
      work.then(function (ok) {
        if (!over) { over = true; done(ok); return; }
        if (ok && S.late) S.late();   // signed in after all, after the wait (review 12 Dec N1): open the host page now
      });
    });
  }
  function opened() {
    try { root.localStorage.setItem("vpShiftStart", String(Date.now())); } catch (e) {}   // a fresh 4 hour shift starts now, as a code at /app
    try { root.location.replace(HOST_PAGE); } catch (e) { root.location.href = HOST_PAGE; }
  }
  /* After the text-code sign-in, the host page (vp-session.js afterSignIn reads this note once, in this tab, 30 minutes). */
  function landOnHostPage() {
    try { root.sessionStorage.setItem("vpAfterSignIn", JSON.stringify({ to: HOST_PAGE, at: Date.now() })); } catch (e) {}
  }

  /* ---- the host account is made (or was there already): signed in here, or one button to the text-code sign-in ---- */
  function words(head, text) { var h = $("hMadeHead"), w = $("hMadeWords"); if (h) h.textContent = head; if (w) w.textContent = text; }
  function made(j) {
    var open = $("hOpen");
    if (open) open.setAttribute("href", safeUrl(j.signin_url, S.mobile));
    /* On another host's team too (Dean, 14 Dec 2026, S4): the Worker's own words, as text, before the rest. */
    var team = typeof j.team_note === "string" && j.team_note.length <= 200 ? j.team_note + " " : "";
    function fallback() {
      landOnHostPage();
      words(WORDS.signHead, team + (j.outcome === "already" ? WORDS.already : WORDS.signWords));
      if (open) open.hidden = false;
      show("hMade");
    }
    if (!j.signin) { fallback(); return Promise.resolve("signin"); }
    words(WORDS.inHead, team + WORDS.inWords);
    if (open) open.hidden = true;
    show("hMade");
    S.late = opened;
    return signInHere(j.signin).then(function (ok) {
      if (!ok) { fallback(); return "signin"; }
      /* A team line gets TEAM_READ ms on screen before the host page opens (it would otherwise flash past). */
      if (team && typeof root.setTimeout === "function") root.setTimeout(opened, TEAM_READ); else opened();
      return "in";
    });
  }

  /* NEVER ASK TWICE (Dean, 12 Dec 2026): the name typed in the /hosts demo box (this tab's sessionStorage "vpHostName", set
     by hosts.html; nothing sent anywhere) fills the business box, if it is still empty. Set as a value, never as HTML. */
  var NAME_KEY = "vpHostName";
  function carriedName() {
    var v = ""; try { v = String(root.sessionStorage.getItem(NAME_KEY) || ""); } catch (e) { v = ""; }
    return v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
  }
  function mount() {
    var bz = $("hBusiness"), cn = carriedName(); if (bz && !bz.value && cn) bz.value = cn;
    $("hForm").addEventListener("submit", begin);
    var tk = $("hTerms"); if (tk) tk.addEventListener("change", function () { syncGo(); if (ticked() && $("hErr") && $("hErr").textContent === WORDS.terms) err("hErr", ""); });
    syncGo();   // a box the browser kept ticked (back, restore) enables the button at once
    if (typeof root.addEventListener === "function") root.addEventListener("pageshow", syncGo);
    $("hCode").addEventListener("submit", check);
    wireBoxes();
    $("hResend").addEventListener("click", resend);
    $("hChange").addEventListener("click", function () { S.id = null; if (S.spent && tsToken() === S.spent) tsReset(); show("hForm"); var n = $("hMobile"); if (n && n.focus) n.focus(); });
    turnstile();
  }
  root.VPHostSignup = { begin: begin, check: check, resend: resend, signinUrl: signinUrl, safeUrl: safeUrl, signInHere: signInHere, WORDS: WORDS, HOST_PAGE: HOST_PAGE, _state: S };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mount); else mount();
})(this);
