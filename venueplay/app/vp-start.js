/* THE NO-CARD START ON THE OFFER PAGE (Dean, 5 Nov 2026; INBOX 80B, 81, 93, 96, as changed by 97).

   "Have a play for free": five boxes (venue, postcode, your name, mobile, email) and pub or club (Dean, 6 Nov 2026:
   asked here so a club has bingo, raffles and members draws open without HQ), a 6-digit code texted to
   the mobile, then one of two screens:
     made   (a venue name and a postcode are enough, Dean 6 Nov 2026; one not on our licensed list is flagged for HQ)
            "Your trivia night is ready." / "Your venue is set up with sample nights to try it." /
            "Your free month starts when you open your host console." then "To see it on your TV, go to venueplay.com.au/tv and type
            this code: ABC123", a slot for the try-it demo (JOB B1, fix/try-demo-10nov) and a way in.
     held   "Thanks, we'll check your venue and get you set up, usually within a business day."
            (the mobile or email is already on venueplay: one free month per mobile and per email).
   The billing Worker decides everything (POST /start/begin, /start/verify, /start/resend); this file only
   draws it. Nothing is made before the code passes, and nothing here is ever billed.

   The forms are REAL <form>s already in the page (venueplay/nsw.html, #start), each box with name= and
   autocomplete= (organization, postal-code, name, tel, email, one-time-code), the vp-details.js pattern, so
   iPhone and Android autofill fill them and the iPhone offers the code from the text. Each form's submit
   button is a real submit: a tap and the keyboard's Go both work, and nothing navigates.

   THE CODE BOXES: six boxes spaced out (Dean: "easy to read and type"). The FIRST carries
   autocomplete="one-time-code" and takes a whole code (autofill or paste) and spreads it across the six.

   NOT SWITCHED ON YET (the Worker answers off: true before migration 170 or without the SMS settings): the
   page falls back to Friday's stopgap, the Talk to us form set to "Set me up a free account", with what they
   typed already in it (window.VPFreeAccountEnquiry, nsw.html). So the button never leads nowhere.
   The same fallback on a SECOND robot-check refusal (403 bot:true): a browser or network that blocks Cloudflare's check
   can still reach us (review 1029 (b), 2 Dec 2026). The Worker now lets an empty token through, so this is the safety net.

   For the try-it demo (JOB B1): when an account is made this fires `vp-start-done` on document with
   { venue, tv_code, go_url, slug, players } and fills window.VPStart.done the same way. The demo draws into
   #st-try-slot, which is in the done screen and hidden until something is put in it.

   FIND YOUR VENUE (Jobs 534, Dean 22 Nov 2026): a search box above the five, the SAME search as Coaster Trivia (the game Worker's
   GET /coaster/venues?q=, pubs first, by name or suburb, three letters at least). Picking a result PRE-FILLS the venue name box
   (still shown and editable: a licence name can be old) and the postcode and pub or club when the result says them; those two are
   then folded behind a small "change" link, and still editable. A box the search cannot answer (the list shows a licensed venue's
   suburb, not its postcode) simply stays open, so we only ask what we do not know. "Can't find it" is the boxes, typed as before.
   A tracked email link (/offer-jan/ABC123, vp-track.js) pre-fills the venue name from what the link already knows. The form
   posts exactly the fields it always did, to the same /start/begin.

   FUNNEL STEPS (Jobs row 653, monthly audit 1 Dec 2026 fix 3: 64 visits to /offer-nov, 0 accounts from this form, and nothing
   said where people stopped). Each step goes out ONCE per page load through the two trackers the page already loads, never a new one:
     vpTrack (app/vp-analytics.js, GA4):   start_submit (the boxes passed the page's own checks and were sent), start_code_sent (the
                                            Worker texted the code), start_signed_in (the code passed and the account was made), each
                                            with { offer: the month, form: "nocard" } so GA can tell them from the card form's start_submit.
     vpTrackStep (app/vp-track.js, first party): form_started (first box typed in), field_first_name / field_contact / field_venue
                                            (vpTrackWatchForm), form_sent with start_submit, account_made with start_signed_in, and
                                            form_abandon (the last box touched) if the page is left before form_sent.
   NOTHING typed goes in any of them: no name, mobile, email, venue or postcode, only the step name (the trackers add the page path and
   their own random session id). Do Not Track, the team opt-out and our robots are refused by the trackers themselves. A tracker that is
   blocked, missing or throws changes nothing here: every call is wrapped, and the form posts and draws exactly as before.

   No em dashes, lowercase venueplay, trivia first. */
(function (root) {
  "use strict";
  var doc = root.document;
  var API = root.VP_START_API || "https://api.venueplay.com.au";
  var GAME = root.VP_GAME_API || "https://game.venueplay.com.au";   // the Coaster Trivia search lives on the game Worker
  var WORDS = {
    held: "Thanks, we'll check your venue and get you set up, usually within a business day.",   // the Worker's words, character for character
    blip: "We couldn’t reach venueplay just then. Check your connection and press the button again.",
    resent: "We’ve sent a new code. It can take a minute to arrive.",
    resendLater: "No new code just now. Try later, or change your details to start again.",   // the host form's words (vp-host-signup.js); the Worker said sent: false
    six: "Type the 6 numbers from the text."
  };
  var S = { id: null, mobile: "", busy: false, ts: null, tsId: null, done: null };

  function $(id) { return doc.getElementById(id); }
  function show(step) {
    ["st-form", "st-code", "st-done", "st-held"].forEach(function (id) { var e = $(id); if (e) e.hidden = id !== step; });
    var e = $(step);
    if (e && e.scrollIntoView) { try { e.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (x) {} }
  }
  function err(id, text) {
    var e = $(id); if (!e) return;
    e.textContent = text || "";
    e.classList.toggle("show", !!text);
  }
  function busy(btn, on, label) {
    S.busy = on;
    if (!btn) return;
    btn.disabled = on;
    if (label) btn.textContent = label;
  }
  function post(path, body) {
    return root.fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j = j || {}; j._status = r.status; return j; }); });
  }
  function val(id) { var e = $(id); return e ? String(e.value || "").trim() : ""; }

  /* ---- funnel steps (Jobs row 653): once each, never typed text, never able to stop the form ---- */
  var MARKED = {};
  function offerMonth() {
    try { var m = root.VP_OFFER && root.VP_OFFER.month; return typeof m === "string" ? m.toLowerCase() : ""; } catch (e) { return ""; }
  }
  function step(name) {
    if (MARKED["s:" + name]) return;
    MARKED["s:" + name] = true;
    try { if (typeof root.vpTrackStep === "function") root.vpTrackStep(name); } catch (e) {}
  }
  function mark(gaName, journeyName) {
    if (MARKED[gaName]) return;
    MARKED[gaName] = true;
    try { if (typeof root.vpTrack === "function") root.vpTrack(gaName, { offer: offerMonth(), form: "nocard" }); } catch (e) {}
    if (journeyName) step(journeyName);
  }
  function watchSteps() {
    var f = $("st-form");
    if (f) f.addEventListener("input", function () { step("form_started"); }, true);   // capture: before the box's own field_ step
    try {
      if (typeof root.vpTrackWatchForm === "function")
        root.vpTrackWatchForm({ "st-find": "venue", "st-venue": "venue", "st-name": "first_name", "st-mobile": "contact", "st-email": "contact" });
    } catch (e) {}
  }

  /* ---- Cloudflare Turnstile, only when the Worker has a site key (the help desk's own switch) ---- */
  function turnstile() {
    var box = $("st-ts"); if (!box) return;
    root.fetch(API + "/help/config?brand=venueplay").then(function (r) { return r.json(); }).then(function (j) {
      var key = j && j.turnstile; if (!key) return;
      var sc = doc.createElement("script"); sc.async = true;
      sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      sc.onload = function () {
        if (!root.turnstile) return;
        S.ts = root.turnstile;
        try { S.tsId = S.ts.render(box, { sitekey: key, appearance: "interaction-only", theme: "dark", action: "start" }); } catch (e) {}
      };
      doc.head.appendChild(sc);
    }).catch(function () {});
  }
  function tsToken() {
    try { return S.ts && S.tsId != null ? (S.ts.getResponse(S.tsId) || "") : ""; } catch (e) { return ""; }
  }

  /* ---- step 1: the five boxes ---- */
  function details() {
    var k = doc.querySelector('#st-form input[name="venue-kind"]:checked');
    return { venue: val("st-venue"), postcode: val("st-postcode"), kind: k ? k.value : "", name: val("st-name"), mobile: val("st-mobile"), email: val("st-email") };
  }
  function begin(ev) {
    if (ev) ev.preventDefault();
    if (S.busy) return;
    err("st-err", "");
    var d = details(), btn = $("st-go");
    var miss = !d.venue ? ["st-venue", "Enter your venue’s name."] : !/^\d{4}$/.test(d.postcode) ? ["st-postcode", "Enter your venue’s 4-digit postcode."]
      : !d.kind ? ["st-kind-pub", "Choose pub or club."]
      : !d.name ? ["st-name", "Enter your name."] : !d.mobile ? ["st-mobile", "Enter your mobile. We text your code to it."]
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) ? ["st-email", "Enter your email."] : null;
    if (miss) { err("st-err", miss[1]); reveal(miss[0]); var m = $(miss[0]); if (m) m.focus(); return; }
    var body = { venue: d.venue, postcode: d.postcode, kind: d.kind, name: d.name, mobile: d.mobile, email: d.email,
      website: val("st-website"), turnstile: tsToken() };
    busy(btn, true, "Sending your code…");
    mark("start_submit", "form_sent");
    post("/start/begin", body).then(function (j) {
      busy(btn, false, "Have a play for free");
      if (j.ok && j.start_id) {
        S.id = j.start_id; S.mobile = d.mobile; S.kind = d.kind;
        mark("start_code_sent");
        var end = $("st-end"); if (end) end.textContent = String(d.mobile).replace(/\D/g, "").slice(-3);
        clearCode(); show("st-code");
        var c = $("st-c1"); if (c) c.focus();
        return;
      }
      // Not switched on, or a Worker from before the start (no route: 404): Friday's Talk to us form, filled in.
      if ((j.off || j._status === 404) && typeof root.VPFreeAccountEnquiry === "function") { root.VPFreeAccountEnquiry(d); return; }
      // The robot check refused twice (it should not since the Worker lets a blocked check through, review 1029 (b)): never a
      // dead end. The second 403 hands what they typed to the same Talk to us form, which takes it without the check.
      if (j.bot && j._status === 403) { S.bots = (S.bots || 0) + 1; if (S.bots >= 2 && typeof root.VPFreeAccountEnquiry === "function") { root.VPFreeAccountEnquiry(d); return; } }
      // Too many tries this hour (429) is never a dead end either (review of 1029 (b), 2 Dec 2026): the cap on starts without
      // the robot check only ever stops people whose browser or network blocks it (a group office's filter). Talk to us, filled in.
      if (j._status === 429 && typeof root.VPFreeAccountEnquiry === "function") { root.VPFreeAccountEnquiry(d); return; }
      err("st-err", j.error || WORDS.blip);
      if (j.field) { var fid = j.field === "kind" ? "st-kind-pub" : "st-" + j.field; reveal(fid); var f = $(fid); if (f) f.focus(); }
      try { if (S.ts && S.tsId != null) S.ts.reset(S.tsId); } catch (e) {}
    }, function () { busy(btn, false, "Have a play for free"); err("st-err", WORDS.blip); });
  }

  /* ---- step 2: the code, six boxes ---- */
  function boxes() { var a = []; for (var i = 1; i <= 6; i++) a.push($("st-c" + i)); return a; }
  function clearCode() { boxes().forEach(function (b) { if (b) b.value = ""; }); err("st-cerr", ""); }
  function code() { return boxes().map(function (b) { return b ? String(b.value || "").replace(/\D/g, "").slice(0, 1) : ""; }).join(""); }
  function spread(from, digits) {
    var bs = boxes(), i = from;
    for (var k = 0; k < digits.length && i < 6; k++, i++) bs[i].value = digits[k];
    var next = bs[Math.min(i, 5)]; if (next) next.focus();
    if (code().length === 6) check();
  }
  function wireBoxes() {
    var bs = boxes();
    bs.forEach(function (b, i) {
      if (!b) return;
      b.addEventListener("input", function () {
        var dg = String(b.value || "").replace(/\D/g, "");
        if (dg.length > 1) { b.value = ""; spread(i, dg); return; }   // autofill or a paste: the whole code
        b.value = dg;
        if (dg && i < 5) bs[i + 1].focus();
        if (code().length === 6) check();
      });
      b.addEventListener("keydown", function (e) {
        if (e.key === "Backspace" && !b.value && i > 0) { bs[i - 1].focus(); bs[i - 1].value = ""; e.preventDefault(); }
      });
      b.addEventListener("paste", function (e) {
        var t = ((e.clipboardData || root.clipboardData) || { getData: function () { return ""; } }).getData("text");
        var dg = String(t || "").replace(/\D/g, "");
        if (dg) { e.preventDefault(); spread(i, dg); }
      });
    });
  }
  function check(ev) {
    if (ev) ev.preventDefault();
    if (S.busy) return;
    var c = code();
    if (c.length !== 6) { err("st-cerr", WORDS.six); return; }
    err("st-cerr", "");
    var btn = $("st-check");
    busy(btn, true, "Checking…");
    post("/start/verify", { start_id: S.id, code: c, kind: S.kind }).then(function (j) {
      busy(btn, false, "Check my code");
      if (j.ok && j.outcome === "made") return done(j);
      if (j.ok) {
        var h = $("st-held-words"); if (h) h.textContent = j.message || WORDS.held;
        var si = $("st-held-signin"); if (si) si.hidden = j.outcome !== "done_before";   // "already dealt with" keeps a way in (A9 S4)
        show("st-held"); return;
      }
      /* The boxes are emptied FIRST: clearCode() also wipes the message line, and it used to run after the words
         were set, so a wrong or run-out code cleared the boxes and said nothing (website audit P1b, 13 Nov 2026). */
      if (j.gone || j._status === 400) { clearCode(); var f = $("st-c1"); if (f) f.focus(); }
      err("st-cerr", j.error || WORDS.blip);
    }, function () { busy(btn, false, "Check my code"); err("st-cerr", WORDS.blip); });
  }
  function resend() {
    if (!S.id) return;
    /* ONE TEXT PER TAP-BURST (website audit P1b, 13 Nov 2026): three quick taps on "Send it again" sent three
       texts, each one costs money and the newest code is the only one that works. One in flight, and not again for 20 s. */
    if (S.resending || (S.resentAt && Date.now() - S.resentAt < 20000)) return;
    S.resending = true; S.resentAt = Date.now();
    post("/start/resend", { start_id: S.id }).then(function (j) { S.resending = false; clearCode(); err("st-cerr", (j && j._status && j._status !== 200) ? (j.error || WORDS.blip) : (j && j.sent === false) ? WORDS.resendLater : WORDS.resent); }, function () { S.resending = false; S.resentAt = 0; err("st-cerr", WORDS.blip); });
  }

  /* ---- the done screen ---- */
  function done(j) {
    var d = { venue: j.venue || val("st-venue"), tv_code: j.tv_code || "", go_url: j.go_url || "", slug: j.slug || "", players: j.players || 10 };
    S.done = d;
    var tc = $("st-tvcode"); if (tc) tc.textContent = d.tv_code;
    var line = $("st-tvline"); if (line) line.hidden = !d.tv_code;
    var open = $("st-open"); if (open) open.setAttribute("href", d.go_url || "/app");
    /* NO SECOND TAP ON THE GO PAGE (taps audit cut 2, Jobs row 486): the code just passed in this tab and the link came
       back in the Worker's answer, not by email, so the go page may press "Open my venueplay" by itself for THIS
       link, once, within 10 minutes. The note's one copy is /app/vp-sametab.js, loaded before this file. */
    try { if (root.VPSameTab) root.VPSameTab.arm(root.sessionStorage, d.go_url); } catch (e) {}
    show("st-done");
    mark("start_signed_in", "account_made");
    /* ONE sign-up event for Meta and GA4 (Dean, 22 Nov 2026), only when the text code made the account (done() runs once per account), guarded like
       the StartTrial line after Stripe on nsw.html. No consent change: vp-pixel.js decides whether fbq exists. */
    try { if (typeof root.fbq === "function") root.fbq("track", "CompleteRegistration"); } catch (e) {}
    try { if (typeof root.gtag === "function") root.gtag("event", "sign_up", { method: "venueplay_free" }); } catch (e) {}
    root.VPStart.done = d;
    try { doc.dispatchEvent(new root.CustomEvent("vp-start-done", { detail: d })); } catch (e) {}
  }

  /* ---- find your venue (Jobs 534): the Coaster Trivia search, filling the boxes below ---- */
  /* The Worker's own word lists (venueplay-game.js COASTER_KIND_PUB / COASTER_KIND_CLUB): a pub word wins ("Club Hotel" is a pub). */
  var KIND_PUB = /(?:^|[^a-z])(hotels?|pubs?|taverns?|inns?|arms)(?![a-z])/i;
  var KIND_CLUB = /(?:^|[^a-z])(rsl|clubs?|bowls|leagues)(?![a-z])/i;
  function guessKind(name) { var n = String(name || ""); return KIND_PUB.test(n) ? "pub" : KIND_CLUB.test(n) ? "club" : ""; }
  /* What a result lets us fill: the name always; the postcode only when the Worker gave a real one; pub or club only when the name says. */
  function fromMatch(m) {
    m = m || {};
    var pc = String(m.postcode || "").trim();
    return { venue: String(m.name || "").trim(), postcode: /^\d{4}$/.test(pc) ? pc : "", kind: guessKind(m.name), on: !!m.on };
  }
  function where(m) { var a = []; if (m.suburb) a.push(m.suburb); if (m.state) a.push(m.state); return a.join(", "); }
  function setHidden(id, h) { var e = $(id); if (e) e.hidden = !!h; }
  function wide(on) { var v = $("st-venue-field"); if (v) v.classList.toggle("full", !!on); }
  /* Fold the postcode and pub-or-club boxes away (what we know), or open them again. */
  function fold(postcodeKnown, kindKnown) {
    setHidden("st-postcode-field", postcodeKnown); setHidden("st-kind-field", kindKnown);
    wide(postcodeKnown);
    var ed = $("st-edit-details"); if (ed) ed.setAttribute("aria-expanded", "false");
  }
  function unfold() {
    setHidden("st-postcode-field", false); setHidden("st-kind-field", false); wide(false);
    var ed = $("st-edit-details"); if (ed) ed.setAttribute("aria-expanded", "true");
    var t = $("st-picked-text"); if (t) t.parentNode.hidden = true;
    var pc = $("st-postcode"); if (pc) pc.focus();
  }
  /* A box we hid that the form needs: open them so the message points at something on screen. */
  function reveal(id) {
    var e = $(id), hid = e && ((e.closest && (e.closest("#st-postcode-field") || e.closest("#st-kind-field"))) || null);
    if (hid && hid.hidden) unfold();
  }
  function pick(m) {
    var f = fromMatch(m), v = $("st-venue"), pc = $("st-postcode");
    if (v) v.value = f.venue;
    if (pc) pc.value = f.postcode;                                   // a picked venue with no postcode on the list: the box empties and is asked
    var pub = $("st-kind-pub"), club = $("st-kind-club"), kf = $("st-kind-field");
    /* An email link that already says pub or club (?vt=, nsw.html) has hidden that question and answered it: the link wins. */
    if (S.linkKind === undefined) S.linkKind = !!(kf && kf.hidden && ((pub && pub.checked) || (club && club.checked)));
    if (!S.linkKind) {
      if (pub) pub.checked = f.kind === "pub";
      if (club) club.checked = f.kind === "club";
    } else f.kind = "";                                              // nothing to say or fold: it is already answered
    err("st-err", "");
    var said = [];
    if (f.postcode) said.push("Postcode " + f.postcode);
    if (f.kind) said.push(f.kind === "pub" ? "a pub" : "a club");
    var line = $("st-picked"), txt = $("st-picked-text"), note = $("st-picked-note");
    if (txt) txt.textContent = said.length ? said.join(", ") + "." : "";
    if (line) line.hidden = !said.length && !f.on;
    if (note) note.hidden = !f.on;
    if (txt && txt.parentNode) txt.parentNode.hidden = !said.length;
    fold(!!f.postcode, !!f.kind || S.linkKind);
    S.picked = f;
    var box = $("st-picks"); if (box) { box.textContent = ""; box.hidden = true; }
    var h = $("st-find-hint"); if (h) h.textContent = "";
    var find = $("st-find"); if (find) find.value = f.venue;
    var next = !f.venue ? v : !f.postcode ? pc : !(f.kind || S.linkKind) ? $("st-kind-pub") : $("st-name");
    if (next && next.focus) next.focus();
  }
  function renderPicks(matches) {
    var box = $("st-picks"); if (!box) return;
    box.textContent = "";
    matches.forEach(function (m) {
      var b = doc.createElement("button"), n = doc.createElement("span"), w = where(m);
      b.type = "button"; b.className = "st-pick";
      n.textContent = m.name; b.appendChild(n);
      var sub = [w, m.on ? "already on venueplay" : ""].filter(Boolean).join(" · ");
      if (sub) { var sm = doc.createElement("small"); sm.textContent = sub; b.appendChild(doc.createTextNode(" ")); b.appendChild(sm); }   // the space is for a screen reader: name, then where
      b.addEventListener("click", function () { pick(m); });
      box.appendChild(b);
    });
    box.hidden = !matches.length;
  }
  function search(typed) {
    var mine = ++S.seq, hint = $("st-find-hint");
    if (hint) hint.textContent = "Looking...";
    root.fetch(GAME + "/coaster/venues?q=" + encodeURIComponent(typed)).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j = j || {}; j._status = r.status; return j; });
    }).then(function (j) {
      if (mine !== S.seq) return;                                      // a newer search has been typed
      if (j._status === 429) { renderPicks([]); if (hint) hint.textContent = "Lots of searches on this wifi. Wait a minute, or type your venue below."; return; }
      if (j._status !== 200) { renderPicks([]); if (hint) hint.textContent = "Search isn’t working right now. Type your venue name and postcode instead."; return; }
      var m = j.matches || [];
      renderPicks(m);
      if (hint) hint.textContent = m.length ? (j.more ? "More match. Keep typing to narrow it." : "") : "Not on our list? Type your venue below.";
    }, function () { if (mine !== S.seq) return; renderPicks([]); if (hint) hint.textContent = "Search isn’t working right now. Type your venue name and postcode instead."; });
  }
  function wireFind() {
    var f = $("st-find"); if (!f) return;
    S.seq = 0;
    f.addEventListener("input", function () {
      root.clearTimeout(S.findTimer);
      var typed = String(f.value || ""), flat = typed.replace(/[^A-Za-z0-9]/g, "");
      if (flat.length < 3) { S.seq++; renderPicks([]); var h = $("st-find-hint"); if (h) h.textContent = typed.trim() ? "Keep typing: three letters finds it." : ""; return; }
      S.findTimer = root.setTimeout(function () { search(typed); }, 250);
    });
    f.addEventListener("keydown", function (e) { if (e.key === "Enter") e.preventDefault(); });   // Go on this box is not the sign-up
    var ed = $("st-edit-details"); if (ed) ed.addEventListener("click", unfold);
  }
  /* A tracked link from our email (vp-track.js reads the code from /offer-jan/ABC123): the venue name its lead has. Nothing new is
     tracked or sent; an unknown code, no code or a slow answer is simply the plain form. */
  function fromLink() {
    if (typeof root.vpTrackCode !== "function" || typeof root.vpTrackLookup !== "function" || !root.vpTrackCode()) return;
    root.vpTrackLookup().then(function (j) {
      var v = $("st-venue");
      if (j && j.found && j.venue && v && !String(v.value || "").trim()) { v.value = j.venue; var f = $("st-find"); if (f && !String(f.value || "").trim()) f.value = j.venue; }
    }).catch(function () {});
  }

  function mount() {
    var f = $("st-form"), c = $("st-code");
    if (!f || !c) return;
    f.addEventListener("submit", begin);
    c.addEventListener("submit", check);
    wireBoxes();
    wireFind();
    watchSteps();
    fromLink();
    var r = $("st-resend"); if (r) r.addEventListener("click", resend);
    var ch = $("st-change"); if (ch) ch.addEventListener("click", function () { S.id = null; show("st-form"); var v = $("st-venue"); if (v) v.focus(); });
    turnstile();
  }

  root.VPStart = { mount: mount, done: null, _state: S, _find: { guessKind: guessKind, fromMatch: fromMatch } };
  /* AT ONCE: the page loads this script straight after the two forms, and the rest of the page (Stripe's script among it)
     can hold DOMContentLoaded back for seconds. A press in that time must never submit the form the browser's way, which
     would reload the page with their details in the address. (Each form also says onsubmit="return false" for the same
     reason, before this file has loaded.) */
  if ($("st-form") && $("st-code")) mount(); else doc.addEventListener("DOMContentLoaded", mount);
})(this);
