/* ============================================================================
   HELP: a short FAQ and a "Contact support" form, on any page, in one line.

   Dean, 19 Oct 2026: "In the patron app/game screen: add a small 'Help' link to a short FAQ,
   plus a 'Contact support' form that creates a ticket ... That gives you a record without phone
   calls." Then: VenuePlay AND PartyPlay, one help desk.

   ONE FILE FOR BOTH SITES. This exact file is also partyplay/lib/vp-help.js, and a suite fails if
   the two differ. A page says what it is with attributes on the script tag:

     VenuePlay phone pages (play, musical, trivia)
       <script src="/app/vp-help.js" data-mode="patron" data-brand="venueplay"></script>
       add data-menu-only="1" for Help in the phone's menu only, no link at the foot. A GAME phone (our logo at the
       foot, #app > .pfoot) ignores it since 12 Nov 2026 (Dean, INBOX 320.7): Help on our logo's line, at the right,
       on every game.
     VenuePlay console, settings, account
       <script src="/app/vp-help.js" data-mode="venue" data-brand="venueplay"></script>
     PartyPlay guest phone
       <script src="/lib/vp-help.js" data-mode="guest" data-brand="partyplay"></script>
     PartyPlay host console
       <script src="/lib/vp-help.js" data-mode="host" data-brand="partyplay"></script>
     PartyPlay home page contact form, drawn into <div id="ppContact"></div>
       <script src="/lib/vp-help.js" data-mode="sales" data-brand="partyplay" data-mount="ppContact"></script>
     VenuePlay public help page (/help), drawn into every [data-vph-audience] inside #helpDesk:
       <script src="/app/vp-help.js" data-mode="page" data-brand="venueplay" data-mount="helpDesk"></script>
       data-vph-audience="patron"  the player's issues, steps, FAQ and form (a patron ticket)
       data-vph-audience="venue"   the venue's issues, steps, FAQ and a form for someone NOT signed
                                   in (help, billing or sales; the console's own form needs a login)
       data-vph-audience="sales"   the enquiry form (a sales ticket)
     Same issues, same steps, same form code as the panel: the page is a second place to SHOW it,
     never a second copy of it.

   THREE RULES IT FOLLOWS.

   1. It never covers the game. The Help link sits IN THE PAGE FLOW, after everything else, never
      fixed over it, and on the phone pages it is also in the menu. The panel only covers the
      screen while somebody has opened it. tools/help-desk-pages.test.py checks this at phone
      width in a real browser, with the BINGO button on screen.

   2. It never breaks the page. Everything is inside a try; a missing FAQ file, a dead Worker or an
      old browser leaves the page exactly as it was.

   3. It reads nothing back. The form submits and is told a ticket number. There is no list of
      past requests anywhere: tickets are for Gflam staff only, and the Worker has no route that
      would give one to this page.

   The words live in /data/help-faq.json on each site, so Dean can change them without code.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  if (!doc || root.__vpHelp) return;
  root.__vpHelp = true;

  var me = doc.currentScript;
  function attr(k, d) { try { return (me && me.getAttribute(k)) || d; } catch (e) { return d; } }
  var MODE = attr("data-mode", "patron");
  var BRAND = attr("data-brand", "venueplay") === "partyplay" ? "partyplay" : "venueplay";
  var MOUNT = attr("data-mount", "");
  /* The help desk is one desk for both brands, on the VenuePlay billing Worker. Overridable for a
     test page with window.VP_HELP_API. */
  var API = root.VP_HELP_API || "https://api.venueplay.com.au";
  var SUPPORT = "support@" + BRAND + ".com.au";
  var NAME = BRAND === "partyplay" ? "PartyPlay" : "venueplay";
  var FAQ_KEY = { patron: "patron", venue: "venue", guest: "guest", host: "host" }[MODE] || "";
  /* THE SUPPORT PHONE (Dean, 20 Oct 2026). VenuePlay VENUES only, SIGNED IN: the console, settings
     and the account page. Since 2 Nov 2026 (Dean) never the public help page, not its venue part and
     not its sales part (INBOX 280, 12 Nov 2026: "venue_public" no longer gets it). Never a player (they use this Help,
     and the phone menu sends players to voicemail) and never PartyPlay, which has no line. The
     billing Worker's VP_SUPPORT_PHONE and VP_SUPPORT_TEL are the same two strings, and
     tools/support-phone.test.py fails if any copy anywhere differs. Who sees it is decided per
     form by phoneFor(ctx), because the help page draws a venue form and a player form side by side. */
  var SUPPORT_PHONE = BRAND === "venueplay" ? { show: "07 5228 3667", tel: "+61752283667" } : null;
  function phoneFor(ctx) { return ctx && ctx.mode === "venue" ? SUPPORT_PHONE : null; }
  /* THE HOURS, BESIDE THE NUMBER (Dean, 1 Nov 2026; INBOX 884): wherever a venue is shown the number, this line comes with
     it, in these words: "Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time)." (the cancel
     page foot in the billing Worker, VP_SUPPORT_HOURS_LINE). Any "press 2" sentence stays; this goes beneath it. Only a
     venue is ever given it (phoneFor), so the public /help page, players and PartyPlay never see the number or the line. */
  var SUPPORT_HOURS = "Monday to Friday, 9am to 5pm (Brisbane time)";
  function hoursLine(ph, cls) {
    var p = doc.createElement("p"); if (cls) p.className = cls;
    p.appendChild(doc.createTextNode("Need a hand? Call us on "));
    var a = doc.createElement("a"); a.textContent = ph.show; a.href = "tel:" + ph.tel; p.appendChild(a);
    p.appendChild(doc.createTextNode(", " + SUPPORT_HOURS + "."));
    return p;
  }
  /* THE NUMBER IN THE WORDS (INBOX 332, 12 Nov 2026). The venue FAQ answer "Contacting us" names the
     landline, and it comes from vp_help_faq, which Dean can edit in HQ. So the words are cleaned where
     they are drawn, not in the database: for every form phoneFor() gives no number to (the public
     /help page, players, PartyPlay), each FAQ question and answer, issue title and step loses the
     number, written any way (07 5228 3667, 0752283667, (07) 5228 3667, +61 7 5228 3667), and any
     "or call and press 4". A signed-in venue (phoneFor gives a number) sees the words as written. */
  var LINE_RX = "(?:\\+\\s*61[\\s.-]*(?:\\(0\\)[\\s.-]*)?|\\b61[\\s.-]*|\\(\\s*0\\s*|\\b0)7\\)?[\\s.-]*5[\\s.-]*2[\\s.-]*2[\\s.-]*8[\\s.-]*3[\\s.-]*6[\\s.-]*6[\\s.-]*7(?!\\d)";
  var PRESS_RX = "(?:\\s+and\\s+press\\s+\\d|\\s*\\(press\\s+\\d[^)]*\\))?";
  function wordsFor(s, ctx) {
    s = String(s == null ? "" : s);
    if (phoneFor(ctx)) return s;
    var call = "call\\s+(?:us\\s+)?(?:on\\s+)?(?:tel:\\s*)?" + LINE_RX + PRESS_RX;
    return s
      // "..., or call 07 5228 3667 (and press 2)": the other way to reach us goes, the sentence stays.
      .replace(new RegExp(",?\\s+or\\s+" + call, "gi"), "")
      // "..., or call and press 4" (billing): no number in it, but it only means the line.
      .replace(/,?\s+or\s+call\s+(?:us\s+)?and\s+press\s+\d/gi, "")
      // "If a game is on right now ..., call 07 5228 3667 and press 2.": the urgent way in for a venue.
      .replace(new RegExp("\\b(c)" + call.slice(1) + "(?=[ \\t]*(?:[.;!?]|$))", "gim"), function (m, c) { return (c === "C" ? "S" : "s") + "ign in and use Help in your console; we answer urgent ones first"; })
      // Anything else that still names it, however worded: that whole sentence goes.
      .replace(new RegExp("[^.!?\\n]*" + LINE_RX + "[^.!?\\n]*[.!?]?[ \\t]*", "gi"), "")
      .replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([.,;])/g, "$1").replace(/^[ \t]+|[ \t]+$/gm, "").replace(/^\s+|\s+$/g, "");
  }
  /* Who a form is for. The panel has one, from the script tag; the help page has one per audience. */
  var CTX = { mode: MODE, faq: FAQ_KEY, page: false };

  function el(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function on(n, ev, fn) { n.addEventListener(ev, function (e) { try { fn(e); } catch (x) {} }); }
  function qs(k) { try { var m = new RegExp("[?&]" + k + "=([^&#]*)").exec(root.location.search || ""); return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : ""; } catch (e) { return ""; } }
  // Text with line breaks, built as nodes, so nothing from the FAQ file is ever read as HTML.
  function lines(n, s) { String(s || "").split("\n").forEach(function (l, i) { if (i) n.appendChild(el("br")); n.appendChild(doc.createTextNode(l)); }); return n; }

  function deviceId() {
    try {
      var k = "vpHelpDev", v = root.localStorage.getItem(k);
      if (!v) { var a = new Uint8Array(12); root.crypto.getRandomValues(a); v = Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); root.localStorage.setItem(k, v); }
      return v;
    } catch (e) { return ""; }
  }

  /* ---- what this page knows about where the person is ---- */
  /* Where a sales enquiry came from: the page, the utm tags, the site that sent them. Marketing attribution only; the Worker checks every field. */
  function leadSource(form) {
    var o = { form: form, page: root.location.pathname }, keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"], saved = null, hit = false;
    try { var q = new root.URLSearchParams(root.location.search); keys.forEach(function (k) { var v = q.get(k); if (v && /^[A-Za-z0-9 _.+-]{1,80}$/.test(v)) { o[k] = v; hit = true; } }); } catch (e) {}
    try { if (doc.referrer) { var h = new root.URL(doc.referrer).hostname; if (h && h !== root.location.hostname) { o.referrer = h; hit = true; } } } catch (e) {}
    try { if (hit) root.sessionStorage.setItem("vp_lead_src", JSON.stringify(o)); else saved = JSON.parse(root.sessionStorage.getItem("vp_lead_src") || "null"); } catch (e) {}
    var su = null; try { su = JSON.parse(root.sessionStorage.getItem("vpsUtm") || "null"); } catch (e) {}   // vp-subscribe.js saves the tags at page load
    if (su && typeof su === "object") keys.forEach(function (k) { if (su[k] && !o[k] && !(saved && saved[k]) && /^[A-Za-z0-9 _.+-]{1,80}$/.test(String(su[k]))) o[k] = String(su[k]); });
    if (saved && typeof saved === "object") keys.concat(["referrer"]).forEach(function (k) { if (saved[k] && !o[k]) o[k] = saved[k]; });
    return o;
  }

  function roomCode() {
    if (BRAND === "partyplay") {
      var c = qs("code"); if (c) return c.toUpperCase();
      var inp = doc.getElementById("code"); return inp && inp.value ? String(inp.value).trim().toUpperCase() : "";
    }
    var lbl = doc.getElementById("roomLabel"), t = lbl ? String(lbl.textContent || "").trim().toUpperCase() : "";
    if (/^[A-Z0-9]{6}$/.test(t)) return t;
    var r = qs("room").toUpperCase(); return /^[A-Z0-9]{6}$/.test(r) ? r : "";
  }
  function venueSlug() {
    try { if (root.VPVenueURL && root.VPVenueURL.slug) return root.VPVenueURL.slug(root.location.search || "") || ""; } catch (e) {}
    return qs("venue");
  }
  function gameName(ctx) {
    if (ctx && ctx.page) return "";   // the help page is not a game: never guess "bingo"
    var p = String(root.location.pathname || "");
    if (/musical/.test(p)) return "musical"; if (/trivia/.test(p)) return "trivia";
    return BRAND === "venueplay" ? "bingo" : "";
  }

  /* ---- styles: one block, prefixed, so nothing on the host page is touched ---- */
  function styles() {
    if (doc.getElementById("vphCss")) return;
    var pp = BRAND === "partyplay";
    var s = el("style"); s.id = "vphCss";
    s.textContent =
      ".vph-foot{text-align:center;padding:22px 16px calc(22px + env(safe-area-inset-bottom));clear:both}" +
      ".pfoot .vph-foot{margin:0;padding:0}.pfoot .vph-link{padding:4px 12px 2px}" +
      ".pfoot.vph-has{display:grid;grid-template-columns:1fr auto 1fr;align-items:center}.pfoot.vph-has > svg{grid-column:2}" +
      ".pfoot.vph-has .vph-foot{grid-column:3;justify-self:end}" +
      ".pfoot.vph-has{padding-bottom:max(12px, env(safe-area-inset-bottom, 0px))!important}" +   /* one spot on every screen and game (320.7) */
      ".vph-link{background:none;border:none;color:#9A9AA4;font:600 13px/1.4 'Manrope',system-ui,sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:8px 12px;-webkit-tap-highlight-color:transparent}" +
      ".vph-link:hover{color:#E7E7EC}" +
      ".vph-bg{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.72);display:flex;align-items:flex-end;justify-content:center}" +
      "@media(min-width:640px){.vph-bg{align-items:center}}" +
      ".vph{background:" + (pp ? "#12101A" : "#121214") + ";color:#E7E7EC;width:100%;max-width:520px;max-height:92vh;overflow:auto;border-radius:18px 18px 0 0;padding:20px 18px calc(22px + env(safe-area-inset-bottom));font:400 15px/1.5 'Manrope',system-ui,sans-serif;box-shadow:0 -10px 40px rgba(0,0,0,.5);-webkit-overflow-scrolling:touch;text-align:left}" +
      "@media(min-width:640px){.vph{border-radius:18px}}" +
      ".vph h2{font:800 22px/1.2 'Hanken Grotesk',system-ui,sans-serif;color:#fff;margin:0}" +
      ".vph h3{font:800 16px/1.3 'Hanken Grotesk',system-ui,sans-serif;color:#fff;margin:22px 0 8px}" +
      ".vph .vph-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}" +
      ".vph .vph-x{background:#1E1E22;border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:999px;width:38px;height:38px;font:700 20px/1 system-ui;cursor:pointer;flex:none}" +
      ".vph details{border-top:1px solid rgba(255,255,255,.08);padding:2px 0}" +
      ".vph summary{cursor:pointer;padding:11px 0;font-weight:700;color:#fff;list-style:none;display:flex;justify-content:space-between;gap:12px}" +
      ".vph summary::-webkit-details-marker{display:none}" +
      ".vph summary::after{content:'+';color:#FF1F8E;font-weight:800;flex:none}" +
      ".vph details[open]>summary::after{content:'\u2212'}" +
      ".vph details p{margin:0 0 12px;color:#C9C9D1}" +
      ".vph label{display:block;font-size:13px;color:#9A9AA4;margin:12px 0 5px}" +
      ".vph input[type=text],.vph input[type=email],.vph input[type=tel],.vph textarea,.vph select{width:100%;box-sizing:border-box;background:#17171A;border:1px solid rgba(255,255,255,.14);color:#E7E7EC;border-radius:10px;padding:12px;font:400 16px/1.4 'Manrope',system-ui,sans-serif;outline:none;text-align:left}" +
      ".vph textarea{min-height:120px;resize:vertical}" +
      ".vph input:focus,.vph textarea:focus,.vph select:focus{border-color:#FF1F8E}" +
      ".vph .vph-chk{display:flex;gap:9px;align-items:flex-start;color:#C9C9D1;font-size:14px;margin-top:12px}" +
      ".vph .vph-chk input{width:18px;height:18px;margin:2px 0 0;accent-color:#FF1F8E;flex:none}" +
      ".vph .vph-go{margin-top:16px;width:100%;border:none;border-radius:12px;padding:15px;background:#FF1F8E;color:#0A0A0B;font:800 16px/1 'Hanken Grotesk',system-ui,sans-serif;cursor:pointer}" +
      ".vph .vph-go:disabled{opacity:.5;cursor:default}" +
      ".vph .vph-err{color:#FF6B8B;font-size:14px;margin-top:10px;min-height:1px}" +
      ".vph .vph-fine{font-size:12.5px;color:#8A8A94;margin-top:12px}" +
      ".vph .vph-fine a,.vph details a{color:#FF8AC4}" +
      ".vph .vph-priv{margin-top:6px;font-size:12px}" +
      ".vph .vph-done{background:#17171A;border:1px solid rgba(53,208,127,.4);border-radius:12px;padding:16px;margin-top:14px;color:#E7E7EC}" +
      ".vph .vph-done b{color:#35D07F}" +
      ".vph .vph-hp{position:absolute!important;left:-9999px!important;width:1px!important;height:1px!important;overflow:hidden!important}" +
      ".vph-inline{max-width:560px;margin:0 auto;text-align:left;font:400 15px/1.5 'Manrope',system-ui,sans-serif}" +
      ".vph .vph-q{margin-top:6px}" +
      ".vph .vph-issues{display:flex;flex-direction:column;gap:8px;margin-bottom:16px}" +
      ".vph .vph-issue{text-align:left;background:#1B1B20;border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:12px;padding:14px 16px;font:700 15px/1.3 'Manrope',system-ui,sans-serif;cursor:pointer}" +
      ".vph .vph-issue:active{border-color:#FF1F8E}" +
      ".vph .vph-issuename{font-size:13px;color:#9A9AA4;margin:4px 0 10px}" +
      ".vph .vph-step{background:#1B1B20;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:18px 16px}" +
      ".vph .vph-stepno{font:800 12px/1 'Hanken Grotesk',system-ui,sans-serif;text-transform:none;color:#FF1F8E;margin-bottom:10px}" +
      ".vph .vph-stepbody{font-size:17px;line-height:1.45;color:#fff}" +
      ".vph .vph-steprow{display:flex;gap:10px;margin-top:16px;flex-wrap:wrap}" +
      ".vph .vph-steprow .vph-go{margin-top:0;flex:1;min-width:130px}" +
      ".vph .vph-still{flex:1;min-width:130px;border:1px solid rgba(255,255,255,.2);background:transparent;color:#E7E7EC;border-radius:12px;padding:15px;font:700 15px/1 'Hanken Grotesk',system-ui,sans-serif;cursor:pointer}" +
      ".vph .vph-back{display:block;background:none;border:none;color:#9A9AA4;text-decoration:underline;text-underline-offset:3px;font:600 13px/1.4 'Manrope',system-ui,sans-serif;padding:14px 0 0;cursor:pointer}" +
      ".vph .vph-msg{padding-top:6px}" +
      ".vph .vph-faqwrap{border-top:none;margin-bottom:6px}" +
      ".vph .vph-faqwrap>summary{color:#C9C9D1;font-weight:700}" +
      ".vph .vph-faqwrap details{margin-left:2px}" +
      ".vph .vph-ts{margin-top:12px}.vph .vph-ts:empty{display:none}" +
      ".vph .vph-call{background:#1B1B20;border:1px solid rgba(255,31,142,.35);border-radius:12px;padding:12px 14px;margin:0 0 14px;color:#E7E7EC;font-size:15px;line-height:1.45}" +
      ".vph .vph-call a{color:#FF8AC4;font-weight:800;white-space:nowrap;text-decoration:underline;text-underline-offset:3px}" +
      ".vph .vph-got{font-size:13.5px;color:#35D07F;margin:6px 0 0;min-height:0}.vph .vph-got:empty{display:none}" +
      ".vph .vph-who{margin-top:20px;padding-top:6px;border-top:1px solid rgba(255,255,255,.08)}" +
      ".vph .vph-whohead{font:800 15px/1.3 'Hanken Grotesk',system-ui,sans-serif;color:#fff;margin:12px 0 0}" +
      ".vph .vph-whonote{font-size:13px;color:#9A9AA4;margin:3px 0 0}.vph .vph-whonote:empty{display:none}" +
      ".vph .vph-about{font-size:14px;color:#C9C9D1;background:#1B1B20;border-radius:10px;padding:10px 12px;margin-bottom:4px}" +
      ".vph-inline .vph{background:transparent;box-shadow:none;max-height:none;padding:0;border-radius:0;max-width:none}";
    doc.head.appendChild(s);
  }

  /* ---- the words: from HQ's editor, through the Worker; the file on this site if that fails ---- */
  var contentPs = {};
  function loadContent(key) {
    var FAQ_KEY = key || CTX.faq;
    if (contentPs[FAQ_KEY]) return contentPs[FAQ_KEY];
    var contentP = contentPs[FAQ_KEY] = root.fetch(API + "/help/content?brand=" + BRAND + "&audience=" + FAQ_KEY)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { if (!j || !j.faq) throw new Error("empty"); return j; })
      .catch(function () {
        // The Worker could not be reached: the FAQ that ships with the site, and no triage.
        return root.fetch("/data/help-faq.json", { cache: "no-cache" })
          .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
          .then(function (d) { var sec = d && d[FAQ_KEY]; return sec ? { faq: sec.items || [], issues: [], fallback: true } : null; })
          .catch(function () { return null; });
      });
    return contentP;
  }
  /* One answer on the triage, best effort: a lost answer must never hold up the person asking.
     Opening an issue ("start") is answered with a proof; every answer after it carries that proof,
     because the Worker only counts answers from a device that really opened the issue. An answer
     waits for its start to come back first. */
  function triage(issue, step, kind) {
    try {
      var send = function (extra) {
        var body = { brand: BRAND, issue_id: issue.id, step_id: step ? step.id : undefined, kind: kind, device: deviceId() };
        for (var k in extra) body[k] = extra[k];
        return root.fetch(API + "/help/triage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
          .then(function (r) { return r.json(); }).catch(function () { return {}; });
      };
      if (kind === "start") { issue._startP = send({}).then(function (j) { issue._proof = (j && j.proof) || ""; }); return; }
      (issue._startP || Promise.resolve()).then(function () { send({ proof: issue._proof || "" }); });
    } catch (e) {}
  }

  /* ---- Cloudflare Turnstile, when HQ has switched it on ----
     The Worker hands the page its site key (in /help/content, or /help/config for the sales form),
     so switching it on is a Worker setting and never a page edit. No key: nothing is loaded and the
     form is exactly as before. The widget is the managed kind: most people never see it. */
  var tsKeyPs = {}, tsScriptP = null;
  function turnstileKey(ctx) {
    var MODE = ctx.mode, k = MODE + ":" + ctx.faq;
    if (tsKeyPs[k]) return tsKeyPs[k];
    tsKeyPs[k] = MODE === "venue" ? Promise.resolve(null)
      : MODE === "sales" ? root.fetch(API + "/help/config?brand=" + BRAND).then(function (r) { return r.json(); }).then(function (j) { return (j && j.turnstile) || null; }).catch(function () { return null; })
      : loadContent(ctx.faq).then(function (d) { return (d && d.turnstile) || null; });
    return tsKeyPs[k];
  }
  function turnstileScript() {
    if (root.turnstile) return Promise.resolve(root.turnstile);
    if (tsScriptP) return tsScriptP;
    tsScriptP = new Promise(function (res) {
      var sc = doc.createElement("script"); sc.async = true;
      sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      sc.onload = function () { res(root.turnstile || null); }; sc.onerror = function () { res(null); };
      doc.head.appendChild(sc);
    });
    return tsScriptP;
  }

  /* "Call us on 07 5228 3667", a real tel: link, for a venue. Built as nodes like everything else. */
  function callLine(ph, sfx) {
    var p = el("p", "vph-call"); p.id = "vphCall" + (sfx || "");
    p.appendChild(doc.createTextNode("Call us on "));
    var a = el("a", "", ph.show); a.href = "tel:" + ph.tel; p.appendChild(a);
    p.appendChild(doc.createTextNode(". If a game is on right now, press 2. "));
    p.appendChild(el("br"));
    p.appendChild(doc.createTextNode("Need a hand? Call us on "));
    var a2 = el("a", "", ph.show); a2.href = "tel:" + ph.tel; p.appendChild(a2);
    p.appendChild(doc.createTextNode(", " + SUPPORT_HOURS + "."));
    return p;
  }

  /* CLOSURE NOTICE (INBOX 853, 26 Nov 2026, Christmas hours). One line from the Worker's closed dates, shown above every
     form in this widget (help page, console, contact form; venueplay and PartyPlay share it, so it holds no brand word).
     Empty and hidden on every ordinary day, and when the Worker cannot be reached: the form is never held up by it. */
  var closureP = null;
  function closureLine() {
    if (!closureP) {
      try { closureP = root.fetch(API + "/help/closure").then(function (r) { return r.json(); }).then(function (j) { return (j && j.closure && j.closure.text) || ""; }).catch(function () { return ""; }); }
      catch (e) { closureP = Promise.resolve(""); }
    }
    return closureP;
  }
  function closureStrip(sfx) {
    var p = el("p", "vph-call vph-closed"); p.id = "vphClosed" + (sfx || ""); p.hidden = true;
    closureLine().then(function (t) { if (t) { p.textContent = t; p.hidden = false; } });
    return p;
  }

  /* ---- the form ---- */
  function field(label, input) { var w = el("div"); var l = el("label", "", label); if (input.id) l.setAttribute("for", input.id); w.appendChild(l); w.appendChild(input); return w; }
  function input(type, id, extra) { var i = el(type === "textarea" ? "textarea" : "input"); if (type !== "textarea") i.type = type; i.id = id; for (var k in (extra || {})) i.setAttribute(k, extra[k]); return i; }

  /* "GOT IT: <VENUE>" (Dean, 29 Oct 2026). While someone types the venue (or the code off the big
     screen), the Worker is asked, gently, whether that is one of our venues. One confident match
     shows its name under the box; anything else shows nothing and the message still goes. The page
     never sends back what it was told: the Worker matches again for itself when the ticket arrives. */
  function softMatch(f, input, place, sfx) {
    if (!input) return;
    var got = el("p", "vph-got"); got.id = "vphGot" + (sfx || ""); got.setAttribute("aria-live", "polite");
    var after = (place || input).parentNode; after.parentNode.insertBefore(got, after.nextSibling);
    var timer = null, asked = "", seq = 0;
    function ask() {
      var v = String(input.value || "").trim(), p = place ? String(place.value || "").trim() : "";
      var key = v + "|" + p;
      if (key === asked) return;
      asked = key;
      if (v.length < 3) { got.textContent = ""; return; }
      var mine = ++seq;
      root.fetch(API + "/help/venue-match", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand: BRAND, venue: v, place: p, device: deviceId() }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (mine === seq) got.textContent = j && j.match ? "Got it: " + j.match : ""; })
        .catch(function () { if (mine === seq) got.textContent = ""; });
    }
    function soon() { clearTimeout(timer); timer = setTimeout(ask, 700); }
    on(input, "input", soon); on(input, "blur", ask);
    if (place) { on(place, "input", soon); on(place, "blur", ask); }
  }

  function buildForm(box, issue, ctx) {
    ctx = ctx || CTX;
    var MODE = ctx.mode, sfx = ctx.sfx || "";
    var venueMode = MODE === "venue", sales = MODE === "sales";
    // A venue on the public help page: not signed in, so it says who it is, and picks the kind.
    var pubVenue = MODE === "venue_public";
    function input2(type, id, extra) { return input(type, id + sfx, extra); }
    var f = el("form"); f.setAttribute("novalidate", ""); f.className = "vph-form";
    var ph = phoneFor(ctx);
    f.appendChild(closureStrip(sfx));
    if (ph) f.appendChild(callLine(ph, sfx));
    if (issue && !venueMode) { var about = el("div", "vph-about"); about.appendChild(el("span", "", "About: ")); about.appendChild(el("b", "", issue.title)); f.appendChild(about); }
    var hp = input2("text", "vphWebsite", { name: "website", tabindex: "-1", autocomplete: "off", "aria-hidden": "true" });
    var hpw = el("div", "vph-hp"); hpw.appendChild(hp); f.appendChild(hpw);

    var name, email, phone, subject, kind, where, pick, replyNeed = false;
    var leadName, leadPlace, leadSite;
    function kinds(list) {
      kind = el("select"); kind.id = "vphKind" + sfx;
      list.forEach(function (o) { var op = el("option", "", o[1]); op.value = o[0]; kind.appendChild(op); });
      if (issue && /bill|invoice|payment|refund/i.test(issue.title)) kind.value = "accounts";
      f.appendChild(field("Kind of request", kind));
    }
    if (venueMode) {
      subject = input2("text", "vphSubject", { maxlength: "200", placeholder: "e.g. TV not showing the game" });
      if (issue) subject.value = issue.title;
      f.appendChild(field("What is it about?", subject));
      kinds([["venue_support", "Help with venueplay"], ["accounts", "Billing or an invoice"]]);
      /* WHICH VENUE. Normally the one this console or account page is on, never asked. Only when the
         page genuinely has none (an HQ login on the account page, say) is the person asked, from a
         list: The Mini Bar's group owner was told "pick your venue first" with nothing to pick from. */
      if (!venueId()) {
        pick = el("select"); pick.id = "vphPick" + sfx;
        var wait = el("option", "", "Loading your venues..."); wait.value = ""; pick.appendChild(wait);
        f.appendChild(field("Which venue is this about?", pick));
        venueChoices().then(function (list) {
          while (pick.firstChild) pick.removeChild(pick.firstChild);
          var first = el("option", "", list.length ? "Choose a venue" : "No venues found"); first.value = ""; pick.appendChild(first);
          list.forEach(function (v) { var o = el("option", "", v.name || "Unnamed venue"); o.value = v.id; pick.appendChild(o); });
          if (list.length === 1) { pick.value = list[0].id; if (pick._refill) pick._refill(); }
        });
      }
    } else {
      if (pubVenue) kinds([["venue_support", "Help with venueplay"], ["accounts", "Billing or an invoice"], ["sales", "Bringing venueplay to my venue"]]);
      var needName = sales || pubVenue;
      name = input2("text", "vphName", { maxlength: "120", autocomplete: "name", placeholder: needName ? "Your name" : "Optional" });
      f.appendChild(field(needName ? "Your name" : "Your name (optional)", name));
      if (pubVenue) { where = input2("text", "vphVenue", { maxlength: "120", autocomplete: "organization", placeholder: "e.g. The Royal Hotel, Tugun" }); f.appendChild(field("Your venue", where)); }
      else if (ctx.page && !sales) { where = input2("text", "vphVenue", { maxlength: "120", placeholder: "Optional: the venue, or the code on the big screen" }); f.appendChild(field("Where were you playing?", where)); }
      /* A VenuePlay sales enquiry says which venue (Dean, 29 Oct 2026): its name and suburb or postcode,
         and its website if they like. Only what setting the venue up needs. */
      if (sales && BRAND === "venueplay") {
        leadName = input2("text", "vphLeadVenue", { maxlength: "120", autocomplete: "organization", placeholder: "e.g. The Royal Hotel" });
        f.appendChild(field("Venue name", leadName));
        leadPlace = input2("text", "vphLeadPlace", { maxlength: "80", autocomplete: "address-level2", placeholder: "e.g. Tugun, or 4224" });
        f.appendChild(field("Suburb or postcode", leadPlace));
        leadSite = input2("text", "vphLeadSite", { maxlength: "200", inputmode: "url", autocomplete: "url", placeholder: "Optional" });
        f.appendChild(field("Venue website (optional)", leadSite));
      }
      if (BRAND === "venueplay") softMatch(f, where || leadName, leadPlace, sfx);
      email = input2("email", "vphEmail", { maxlength: "200", autocomplete: "email", inputmode: "email", placeholder: "you@example.com" });
      f.appendChild(field("Your email, so we can reply", email));
      if (sales || pubVenue) { phone = input2("tel", "vphPhone", { maxlength: "30", autocomplete: "tel", placeholder: "Optional" }); f.appendChild(field("Phone (optional)", phone)); }
    }
    var msg = input2("textarea", "vphMsg", { maxlength: "4000", placeholder: venueMode || pubVenue ? "What is happening, and on which screen?" : "How can we help?" });
    f.appendChild(field("Message", msg));
    if (venueMode) {
      /* YOUR DETAILS, FILLED IN (Dean, 4 Nov 2026: "auto-fill their name, email and phone. They
         shouldn't have to type what we already know"). The Worker says what it knows about THIS
         signed-in login (POST /help/venue/me, the token proves who; nothing is ever read from the
         address), and the boxes start with it. They are ordinary boxes: change anything, and what
         is in them is what is sent. HQ View as is told nothing, so Dean's own details never land
         on a venue's form. A box the person has already typed in is never overwritten.
         WHERE WE REPLY. HQ answers by email only, and hosts sign in by phone, so a login we know no
         email for is ASKED for one (Dean, 21 Oct 2026). One we know may leave it blank.
         There is no "Happening now" tick any more: the Worker marks a request urgent itself when a
         game or lobby is open at the venue, because that is why they are writing. */
      var who = el("div", "vph-who"); who.id = "vphWho" + sfx;
      who.appendChild(el("h4", "vph-whohead", "Your details"));
      var whoNote = el("p", "vph-whonote"); whoNote.id = "vphWhoNote" + sfx; who.appendChild(whoNote);
      name = input2("text", "vphName", { maxlength: "120", autocomplete: "name", placeholder: "Your name" });
      who.appendChild(field("Your name", name));
      var replyTo = input2("email", "vphReply", { maxlength: "200", autocomplete: "email", inputmode: "email", placeholder: "you@example.com" });
      var replyField = field("Your email, so we can reply", replyTo); who.appendChild(replyField);
      phone = input2("tel", "vphPhone", { maxlength: "30", autocomplete: "tel", inputmode: "tel", placeholder: "Optional" });
      who.appendChild(field("Your phone (optional)", phone));
      f.appendChild(who);
      [name, replyTo, phone].forEach(function (n) { on(n, "input", function () { n._typed = true; }); });
      var askedFor = 0;
      var fillWho = function () {
        var mine = ++askedFor, vid = venueId() || (pick ? pick.value : "");
        return knownDetails(vid).then(function (k) {
          if (mine !== askedFor) return;
          if (!k) return loginEmail().then(function (have) { if (mine === askedFor) replyNeed = !have; });
          var put = function (n, v) { if (!n._typed) n.value = v || ""; return !!v; };
          var any = [put(name, k.name), put(replyTo, k.email), put(phone, k.phone)].some(Boolean);
          replyNeed = !k.email;
          whoNote.textContent = any ? "Filled in from your login. Change anything that is not right." : "";
        });
      };
      fillWho();
      if (pick) { on(pick, "change", fillWho); pick._refill = fillWho; }
    }
    // Turnstile sits just above Send, and only when it is switched on.
    var ts = { box: el("div", "vph-ts"), id: null, on: false };
    f.appendChild(ts.box);
    if (!venueMode) turnstileKey(ctx).then(function (key) {
      if (!key) return;
      ts.on = true;
      return turnstileScript().then(function (T) {
        if (!T) return;
        try { ts.id = T.render(ts.box, { sitekey: key, appearance: "interaction-only", theme: "dark", action: "help-" + MODE.replace("_", "-") }); } catch (e) {}
      });
    });
    var go = el("button", "vph-go", "Send"); go.type = "submit"; f.appendChild(go);
    var err = el("div", "vph-err"); err.setAttribute("role", "alert"); f.appendChild(err);
    /* The small print: ONE plain sentence, then the privacy policy as its own small link
       (Dean, 21 Oct 2026: "Reply by email. Privacy policy. Or email ..." read as three fragments). */
    var fine = el("div", "vph-fine"); fine.id = "vphFine" + sfx;
    if (venueMode || pubVenue) {
      // The phone is the call line at the top of this form; it is not said twice.
      fine.appendChild(doc.createTextNode("We'll reply by email."));
    } else {
      fine.appendChild(doc.createTextNode("We only use your email to reply to this message."));
    }
    f.appendChild(fine);
    var priv = el("div", "vph-fine vph-priv");
    var a = el("a", "", "Privacy policy"); a.href = "/privacy"; a.target = "_blank"; a.rel = "noopener"; priv.appendChild(a);
    priv.appendChild(doc.createTextNode(" \u00b7 "));
    var ml = el("a", "", SUPPORT); ml.href = "mailto:" + SUPPORT; priv.appendChild(ml);
    f.appendChild(priv);

    on(f, "submit", function (e) {
      e.preventDefault();
      err.textContent = "";
      var body, url = API + "/help/ticket", headers = { "Content-Type": "application/json" };
      var m = String(msg.value || "").trim();
      if (!m) { err.textContent = "Type your message first."; msg.focus(); return; }
      if (m.length > 4000) { err.textContent = "That is a bit long. Keep it under 4,000 characters."; return; }
      if (venueMode) {
        if (!String(subject.value || "").trim()) { err.textContent = "Give it a short subject."; subject.focus(); return; }
        var re = String(replyTo.value || "").trim();
        if ((replyNeed || re) && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(re)) { err.textContent = "Put in your email so we can reply. We answer by email."; replyTo.focus(); return; }
        var pn = String(phone.value || "").trim();
        if (pn && !/^[+0-9 ()\-.]{6,30}$/.test(pn)) { err.textContent = "That phone number does not look right. Leave it blank if you like."; phone.focus(); return; }
        body = { venue_id: venueId() || (pick ? pick.value : ""), subject: subject.value, message: m, category: kind.value, reply_email: re,
                 name: String(name.value || "").trim(), phone: pn, issue_id: issue ? issue.id : undefined };
        url = API + "/help/venue/ticket";
        if (!body.venue_id) { err.textContent = "Choose which venue this is about."; try { pick.focus(); } catch (e) {} return; }
      } else {
        var em = String(email.value || "").trim();
        if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(em)) { err.textContent = "Put in your email so we can reply."; email.focus(); return; }
        if ((sales || pubVenue) && !String(name.value || "").trim()) { err.textContent = "Put in your name."; name.focus(); return; }
        var w = where ? String(where.value || "").trim() : "";
        if (pubVenue && !w) { err.textContent = "Tell us which venue, so we can look it up."; where.focus(); return; }
        if (leadName && !String(leadName.value || "").trim()) { err.textContent = "Put in the venue's name."; leadName.focus(); return; }
        if (leadPlace && !String(leadPlace.value || "").trim()) { err.textContent = "Put in the venue's suburb or postcode."; leadPlace.focus(); return; }
        // A public venue form is "venue" (help or billing) or "sales"; the Worker files it by that.
        var k = pubVenue ? (kind.value === "sales" ? "sales" : "venue") : sales ? "sales" : (MODE === "host" ? "host" : "patron");
        body = { brand: BRAND, kind: k, name: name.value, email: em,
                 phone: phone ? phone.value : "", message: m, code: roomCode(), slug: BRAND === "venueplay" ? venueSlug() : "",
                 game: sales || pubVenue ? "" : gameName(ctx), device: deviceId(), website: hp.value, issue_id: issue ? issue.id : undefined };
        if (leadName) { body.venue_name = String(leadName.value || "").trim(); body.locality = String(leadPlace.value || "").trim(); body.venue_site = String(leadSite.value || "").trim(); }
        if (k === "sales") try { body.source = leadSource("help"); } catch (e) {}   // where this lead came from (marketing attribution, no IP)
        if (pubVenue) { body.category = kind.value; body.venue = w; }
        else if (/^[A-Za-z0-9]{6}$/.test(w)) body.code = w.toUpperCase();   // the code off the big screen
        else if (w) body.venue = w;
        if (ts.on) {
          var tok = ""; try { tok = root.turnstile && ts.id !== null ? root.turnstile.getResponse(ts.id) : ""; } catch (e) {}
          if (!tok) { err.textContent = "One moment while we check you are a person, then press Send again. If it will not go, email " + SUPPORT + "."; return; }
          body.turnstile = tok;
        }
      }
      go.disabled = true; go.textContent = "Sending...";
      authHeader(venueMode).then(function (h) {
        if (h) headers.Authorization = h;
        return root.fetch(url, { method: "POST", headers: headers, body: JSON.stringify(body) });
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; });
      }).then(function (res) {
        if (!res.ok || !res.j || res.j.error) { var we = new Error((res.j && res.j.error) || ""); we.fromWorker = true; throw we; }
        var done = el("div", "vph-done");
        done.setAttribute("role", "status");
        var no = res.j.ticket_no;
        done.appendChild(el("b", "", "Thanks, we'll email you."));
        if (no) { done.appendChild(el("br")); done.appendChild(doc.createTextNode("Your ticket number is #" + no + ". Quote it if you write to us.")); }
        f.parentNode.replaceChild(done, f);
      }).catch(function (x) {
        go.disabled = false; go.textContent = "Send";
        try { if (ts.on && root.turnstile && ts.id !== null) root.turnstile.reset(ts.id); } catch (e) {}
        /* Only words the Worker sent are shown. A dropped connection throws the browser's own "Failed to fetch" (Safari: "Load failed"),
           which is not for a customer (website audit P1b, 13 Nov 2026). */
        err.textContent = (x && x.fromWorker && x.message) || ("We could not send that. Please try again, or email " + SUPPORT + ".");
      });
    });
    box.appendChild(f);
    if (!ctx.noFocus) try { (venueMode ? (issue ? msg : subject) : pubVenue ? name : email).focus(); } catch (e) {}
    return f;
  }

  /* The venue this page is on. The account page says which one it is showing (VP_HELP_VENUE); a
     console has it in its context; HQ "View as" keeps it in vpImpersonate. Never a guess beyond those. */
  function venueId() {
    try { if (typeof root.VP_HELP_VENUE === "function") { var pv = root.VP_HELP_VENUE(); if (pv) return pv; } } catch (e) {}
    try {
      var c = root.VP && root.VP.__helpCtx;
      if (c && c.currentVenueId) return c.currentVenueId;
      // One venue is an answer; several with none current is a question, asked with a picker.
      if (c && c.staff && c.staff.length === 1) return c.staff[0].venue_id;
    } catch (e) {}
    try { var imp = JSON.parse(root.localStorage.getItem("vpImpersonate") || "null"); if (imp && imp.id) return imp.id; } catch (e) {}
    return "";
  }
  /* Venues to choose from, when the page has none: the account page's own list, else this login's
     venues, else (an HQ login) every venue, paged and ordered so none is missed past 1,000. */
  function venueChoices() {
    try { if (typeof root.VP_HELP_VENUES === "function") { var l = root.VP_HELP_VENUES(); if (l && l.length) return Promise.resolve(l); } } catch (e) {}
    try {
      var c = root.VP && root.VP.__helpCtx, cl = c && c.client;
      if (!cl) return Promise.resolve([]);
      var ids = (c.staff || []).map(function (x) { return x.venue_id; }).filter(Boolean);
      if (ids.length) return cl.from("vp_venues").select("id,name,slug").in("id", ids).order("name").then(function (r) { return (r && r.data) || []; }).catch(function () { return []; });
      if (!c.isAdmin) return Promise.resolve([]);
      var all = [];
      var page = function (from) {
        return cl.from("vp_venues").select("id,name,slug").order("name").order("id").range(from, from + 999).then(function (r) {
          var rows = (r && r.data) || []; all = all.concat(rows);
          return rows.length ? page(from + rows.length) : all;   // stop on an EMPTY page, never a short one
        });
      };
      return page(0).catch(function () { return all; });
    } catch (e) { return Promise.resolve([]); }
  }
  /* The email this login signs in with, or "" (a host who signs in by phone has none). */
  function loginEmail() {
    if (!root.VP || !root.VP.getClient) return Promise.resolve("");
    try {
      return root.VP.getClient().auth.getSession().then(function (r) {
        var u = r && r.data && r.data.session && r.data.session.user; return (u && u.email) || "";
      }).catch(function () { return ""; });
    } catch (e) { return Promise.resolve(""); }
  }
  /* What the Worker already knows about THIS signed-in login at that venue: { name, email, phone },
     or null when it could not say (no login, no venue yet, an older Worker, offline). A POST with the
     token, never a query string. */
  function knownDetails(vid) {
    if (!vid) return Promise.resolve(null);
    return authHeader(true).then(function (h) {
      if (!h) return null;
      return root.fetch(API + "/help/venue/me", { method: "POST", headers: { "Content-Type": "application/json", Authorization: h }, body: JSON.stringify({ venue_id: vid }) })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { return j && !j.error ? { name: String(j.name || ""), email: String(j.email || ""), phone: String(j.phone || "") } : null; });
    }).catch(function () { return null; });
  }
  /* "{tv_link}" in a step is the venue's own TV address when this page knows it, written the way the
     account page writes it (venueplay.com.au/tv?<slug>); anywhere else, where to find it. */
  function venueSlug2() {
    var id = venueId();
    try { var c = root.VP && root.VP.__helpCtx; if (c && c.venue && c.venue.slug && (!id || c.venue.id === id)) return c.venue.slug; } catch (e) {}
    try { if (typeof root.VP_HELP_VENUES === "function") { var l = root.VP_HELP_VENUES() || []; for (var i = 0; i < l.length; i++) if (l[i] && l[i].id === id && l[i].slug) return l[i].slug; } } catch (e) {}
    return "";
  }
  function fillStep(s, ctx) {
    return String(s || "").replace(/\{tv_link\}/g, function () {
      /* Dean, 5 Nov 2026: everywhere says venueplay.com.au/tv, and the venue types its screen code. */
      return "venueplay.com.au/tv (then type the six-character screen code from your host console)";
    });
  }
  function authHeader(need) {
    if (!need || !root.VP || !root.VP.getClient) return Promise.resolve("");
    try {
      return root.VP.getClient().auth.getSession().then(function (r) {
        var t = r && r.data && r.data.session && r.data.session.access_token; return t ? "Bearer " + t : "";
      }).catch(function () { return ""; });
    } catch (e) { return Promise.resolve(""); }
  }

  /* ---- the panel: "What's your issue?", then ONE step at a time, then the form ----
     Never a wall of text. The issue list first; pick one and the screen holds a single step with
     two buttons. "Still not working" brings the next step and nothing else. After the last one
     (or for an issue with no steps, or "send us a message") the contact form opens, already
     about that issue. The FAQ sits under the list, folded, and is not shown during the steps. */
  var lastFocus = null;
  function openPanel() {
    styles();
    if (doc.getElementById("vphBg")) return;
    lastFocus = doc.activeElement;
    var bg = el("div", "vph-bg"); bg.id = "vphBg";
    var p = el("div", "vph"); p.setAttribute("role", "dialog"); p.setAttribute("aria-modal", "true"); p.setAttribute("aria-labelledby", "vphTitle");
    var top = el("div", "vph-top"); var h = el("h2", "", MODE === "venue" ? "Help for venues" : MODE === "host" ? "Help for hosts" : "Help"); h.id = "vphTitle";
    var x = el("button", "vph-x", "×"); x.type = "button"; x.setAttribute("aria-label", "Close help");
    top.appendChild(h); top.appendChild(x); p.appendChild(top);
    var flow = el("div"); flow.id = "vphFlow"; p.appendChild(flow);
    bg.appendChild(p); doc.body.appendChild(bg);
    function close() { try { bg.parentNode.removeChild(bg); } catch (e) {} doc.removeEventListener("keydown", esck); try { lastFocus && lastFocus.focus(); } catch (e) {} }
    function esck(e) { if (e.key === "Escape") close(); }
    on(x, "click", close);
    on(bg, "click", function (e) { if (e.target === bg) close(); });
    doc.addEventListener("keydown", esck);
    try { x.focus(); } catch (e) {}
    runFlow(flow, CTX, close, p);
  }

  /* The flow itself: the issues, one step at a time, the FAQ, the form. The panel runs it in a
     dialog; the help page runs it in the page, once per audience. ONE copy of it either way. */
  function runFlow(flow, ctx, close, scroller) {
    var sfx = ctx.sfx || "";
    function clear() {
      while (flow.firstChild) flow.removeChild(flow.firstChild);
      try { if (scroller) scroller.scrollTop = 0; else if (flow.getBoundingClientRect().top < 0) flow.scrollIntoView({ block: "start" }); } catch (e) {}
    }
    function backLink(label, fn) { var b = el("button", "vph-back", label); b.type = "button"; on(b, "click", fn); return b; }
    var data = null;

    function showIssues() {
      clear();
      var ph = phoneFor(ctx);
      if (ph) flow.appendChild(callLine(ph, sfx));
      var issues = (data && data.issues) || [];
      if (issues.length) {
        flow.appendChild(el("h3", "vph-q", "What's your issue?"));
        var list = el("div", "vph-issues");
        issues.forEach(function (it) {
          var b = el("button", "vph-issue", wordsFor(it.title, ctx)); b.type = "button"; b.setAttribute("data-issue", it.id);
          on(b, "click", function () { triage(it, null, "start"); if (it.steps && it.steps.length) showStep(it, 0); else showForm(it); });
          list.appendChild(b);
        });
        flow.appendChild(list);
      }
      var faq = (data && data.faq) || [];
      if (faq.length) {
        var det = el("details", "vph-faqwrap"); det.id = "vphFaq" + sfx;
        det.appendChild(el("summary", "", "Questions and answers"));
        if (!issues.length) det.open = true;
        if (ctx.page) det.open = true;   // on the help page the answers ARE the page: open
        faq.forEach(function (it) {
          var d = el("details"); d.appendChild(el("summary", "", wordsFor(it.q, ctx))); d.appendChild(lines(el("p"), wordsFor(it.a, ctx)));
          /* A venue's FAQ answer that names the number gets the hours line beneath it (INBOX 884). */
          if (phoneFor(ctx) && new RegExp(LINE_RX).test(String(it.a || "")) && !/Monday to Friday/i.test(String(it.a || ""))) d.appendChild(hoursLine(phoneFor(ctx)));   // an answer HQ edited to say the hours itself gets no second line
          det.appendChild(d);
        });
        flow.appendChild(det);
      }
      if (!data) flow.appendChild(lines(el("p", "vph-fine"), "Help could not load just now. You can still send us a message."));
      var msgLink = el("button", "vph-back vph-msg", issues.length ? "Or send us a message" : "Send us a message"); msgLink.type = "button";
      on(msgLink, "click", function () { showForm(null); });
      flow.appendChild(msgLink);
    }

    function showStep(issue, i) {
      clear();
      var step = issue.steps[i], n = issue.steps.length;
      flow.appendChild(el("div", "vph-issuename", wordsFor(issue.title, ctx)));
      var card = el("div", "vph-step"); card.setAttribute("data-step", step.id);
      card.appendChild(el("div", "vph-stepno", "Step " + (i + 1) + " of " + n));
      card.appendChild(el("div", "vph-stepbody", wordsFor(fillStep(step.body, ctx), ctx)));
      var row = el("div", "vph-steprow");
      var fixed = el("button", "vph-go vph-fixed", "Fixed it"); fixed.type = "button";
      var still = el("button", "vph-still", "Still not working"); still.type = "button";
      on(fixed, "click", function () {
        triage(issue, step, "fixed");
        clear();
        var done = el("div", "vph-done"); done.setAttribute("role", "status");
        done.appendChild(el("b", "", "Good, glad that sorted it.")); flow.appendChild(done);
        var ok = el("button", "vph-go", "Done"); ok.type = "button"; on(ok, "click", close || showIssues); flow.appendChild(ok);
      });
      on(still, "click", function () {
        triage(issue, step, "not_fixed");
        if (i + 1 < n) showStep(issue, i + 1); else showForm(issue);
      });
      row.appendChild(fixed); row.appendChild(still); card.appendChild(row);
      flow.appendChild(card);
      flow.appendChild(backLink("Back to the list", showIssues));
      try { fixed.focus(); } catch (e) {}
    }

    function showForm(issue) {
      clear();
      flow.appendChild(el("h3", "vph-q", issue && issue.steps && issue.steps.length ? "Sorry that did not fix it. Tell us what is happening." : ctx.page ? "Send us a message" : "Contact support"));
      buildForm(flow, issue, ctx);
      flow.appendChild(backLink("Back to the list", showIssues));
    }

    loadContent(ctx.faq).then(function (d) { data = d; showIssues(); });
  }
  root.VPHelp = { open: openPanel, mode: MODE, brand: BRAND };

  /* ---- where the way in goes, per page ---- */
  function footLink(container) {
    var w = el("div", "vph-foot"); w.id = "vphFoot";
    var b = el("button", "vph-link", "Help"); b.type = "button"; b.id = "vphLink";
    b.setAttribute("aria-haspopup", "dialog");
    on(b, "click", openPanel); w.appendChild(b); container.appendChild(w);
  }
  function mount() {
    styles();
    if (MODE === "sales") {
      var m = doc.getElementById(MOUNT); if (!m) return;
      var wrap = el("div", "vph-inline"); var p = el("div", "vph"); wrap.appendChild(p); buildForm(p); m.appendChild(wrap);
      return;
    }
    if (MODE === "page") {
      // The public help page: each [data-vph-audience] gets that audience's flow, in the page.
      var pm = doc.getElementById(MOUNT); if (!pm) return;
      Array.prototype.forEach.call(pm.querySelectorAll("[data-vph-audience]"), function (box) {
        var aud = box.getAttribute("data-vph-audience");
        var ctx = aud === "venue" ? { mode: "venue_public", faq: "venue", page: true, sfx: "-venue" }
                : aud === "patron" ? { mode: "patron", faq: "patron", page: true, sfx: "-patron" }
                : aud === "sales" ? { mode: "sales", faq: "", page: true, sfx: "-sales", noFocus: true } : null;
        if (!ctx) return;
        var w = el("div", "vph-inline"), pv = el("div", "vph"); w.appendChild(pv); box.appendChild(w);
        if (aud === "sales") { buildForm(pv, null, ctx); return; }
        var fl = el("div", "vph-pageflow"); fl.id = "vphFlow" + ctx.sfx; pv.appendChild(fl);
        runFlow(fl, ctx, null, null);
      });
      return;
    }
    if (MODE === "venue") {
      // Into the header's own buttons, beside Account and Sign out.
      var acts = doc.querySelector("header .hactions");
      if (!acts) return;
      var b = el("button", "hact", "Help"); b.type = "button"; b.id = "vphLink"; b.setAttribute("aria-haspopup", "dialog");
      on(b, "click", openPanel);
      // Before Sign out (the last button), so a Back link that sits first stays first: Back, Help, Sign out (3 Nov 2026).
      acts.insertBefore(b, acts.lastElementChild);
      // Which venue: the same context the page itself uses, never a guess.
      try { if (root.VP && root.VP.ready) root.VP.ready().then(function (c) { root.VP.__helpCtx = c; }).catch(function () {}); } catch (e) {}
      return;
    }
    if (MODE === "host") {
      var t = doc.querySelector(".top") || doc.body;
      var hb = el("button", "vph-link", "Help"); hb.type = "button"; hb.id = "vphLink"; hb.setAttribute("aria-haspopup", "dialog");
      hb.style.marginLeft = "auto"; on(hb, "click", openPanel);
      t.appendChild(hb);
      return;
    }
    // patron and guest: in the flow at the very end of the page, never over the game.
    var app = doc.getElementById("app") || doc.querySelector(".app");
    var menu = doc.getElementById("menuPanel");
    /* EVERY GAME SCREEN, THE SAME SPOT (Dean, INBOX 320.7, 12 Nov 2026): on a game phone, the one with our logo at the
       foot (#app > .pfoot: bingo, musical bingo, trivia), Help sits on that logo's line, at the right (the button on the
       right Dean allowed where space is tight: under the logo pushed a 375x667 trivia and musical screen past the
       bottom), on every screen of every game, whatever data-menu-only says. That attribute (the trivia phone 3 Nov, the musical phone 4 Nov: Help in the
       menu only) still keeps any other page's Help in its menu only. */
    var pfoot = null;
    if (MODE === "patron" && app) for (var k = 0; k < app.children.length; k++) { if ((" " + app.children[k].className + " ").indexOf(" pfoot ") >= 0) { pfoot = app.children[k]; break; } }
    if (pfoot) { footLink(pfoot); pfoot.classList.add("vph-has"); }   // on our logo's line, at the right: no extra height
    else if (!(attr("data-menu-only", "") === "1" && menu)) footLink(MODE === "guest" ? doc.body : (app || doc.body));
    // And in the phone's own menu, which is where people look.
    if (menu) {
      var mi = el("button", "menuitem", "Help and contact"); mi.type = "button"; mi.id = "vphMenu";
      on(mi, "click", function () { try { menu.classList.add("hidden"); } catch (e) {} openPanel(); });
      var leave = doc.getElementById("leaveBtn");
      if (leave && leave.parentNode === menu) menu.insertBefore(mi, leave); else menu.appendChild(mi);
    }
  }
  try {
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", function () { try { mount(); } catch (e) {} });
    else mount();
  } catch (e) {}
})(window);
