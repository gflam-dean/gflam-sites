/* "YOUR NAME AND MOBILE": the first screen after the one-off sign-in link (Dean, 29 Oct 2026).

   "we don't actually get the email addresses of the host so it's got to be phone number... when they
   sign up on boarding they get a link that is a one off link that gets them to ask the first question
   name and phone number... Automatic sign in they click it once that's it"

   Shown to a signed-in venue login (owner, manager or host) whose login has NO mobile on it, before
   anything else in the console: the one-off link (/app/go) signs them in, and this asks two things.

     name    goes on their login (Auth user_metadata.full_name, with the phone change below) and on
             their venue staff rows (POST /account/my-name), so HQ and the Hosts list show who they are.
     mobile  goes on their login ONLY after they type the code texted to it: Supabase Auth's own phone
             change (updateUser, then verifyOtp type "phone_change"), which keeps the new number pending
             until it is verified. It is stored as Auth stores every sign-in number (+614XXXXXXXX, the
             same toE164 the sign-in page uses), so from then on they sign in with it by text code.

   WHY THE TEXT CODE BEFORE IT IS SAVED. That number becomes the key to the venue's account and the opt-in
   player data behind it. A typo saved unchecked would either lock them out at the 4 hour sign-out (their
   one-off link is spent by then) or hand the login to whoever owns the mistyped number. One code now also
   proves texts reach them before they depend on it.

   WHEN TEXTS DO NOT ARRIVE (the 21 Oct outage): once a code has been asked for, "Code not arriving? Carry
   on for now" saves the name and lets them in for this sign-in only. It asks again next time.

   HQ View as never sees it (the console only calls it for a staff login). The 4 hour sign-out is not
   touched: this is a screen of the signed-in console, nothing more. Everything a person reads is set with
   textContent; nothing they typed is ever parsed as HTML. No em dashes in anything a person reads. */
(function (root) {
  "use strict";
  var BILLING_API = "https://api.venueplay.com.au";
  /* The support hours, beside the number wherever this page shows it (Dean, 1 Nov 2026; INBOX 884): the same line as the cancel page foot (tools/test-support-hours-884.js). */
  var SUPPORT_HOURS_LINE = "Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).";
  var LATER = "vpAboutYouLater:";   // localStorage, per login AND per sign-in: "carry on for now" holds for this sign-in only
  /* LOCAL, NOT SESSION, STORAGE (Dean, 29 Oct 2026). sessionStorage is one TAB: the card step opened Stripe,
     Stripe's back arrow came back to /app in a fresh tab, and this screen asked for his name and mobile all
     over again, empty, which read as being signed out. The value is the sign-in's own start (vpShiftStart),
     so a new sign-in still asks again, and every tab of THIS sign-in agrees. */
  /* "This sign-in" is this shift: the flag holds the shift's start (vpShiftStart, set at every sign-in), so a
     new sign-in in the same tab, after the 4 hour sign-out, asks again. */
  function shiftNow(shift) {
    if (shift && typeof shift.getItem === "function") { try { return shift.getItem("vpShiftStart") || ""; } catch (e) { return ""; } }
    try { return (root.localStorage && root.localStorage.getItem("vpShiftStart")) || ""; } catch (e) { return ""; }
  }

  var C = { ink: "#0A0A0B", ink2: "#141418", pink: "#FF1F8E", pinkSoft: "#FF8CC6", text: "#E7E7EC", muted: "#C9C9D1", faint: "#8A8A94", line: "rgba(255,255,255,.12)", ok: "#2BD47D" };
  var FONT = "font-family:Manrope,system-ui,sans-serif";
  var HEAD = "'Hanken Grotesk',Manrope,sans-serif";
  var BTN = "display:block;width:100%;min-height:48px;padding:13px 20px;border-radius:12px;border:none;font:700 15px/1.4 " + HEAD + ";cursor:pointer;box-sizing:border-box;outline-color:" + C.pinkSoft;
  var BTN_PINK = BTN + ";background:" + C.pink + ";color:#0A0A0B";
  var INPUT = "display:block;width:100%;box-sizing:border-box;min-height:48px;padding:12px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:" + C.ink + ";color:#FFFFFF;font:inherit;font-size:16px;margin:0 0 14px;outline-color:" + C.pink;
  var LABEL = "display:block;font-size:13px;font-weight:700;color:" + C.muted + ";margin:0 0 6px";

  /* An Australian mobile as Auth stores a sign-in number: +614XXXXXXXX. Anything else is refused before a
     text is sent. Same answer as the sign-in page's toE164 for every 04 number. */
  function mobileE164(raw) {
    var d = String(raw || "").replace(/[^0-9]/g, "");
    if (/^04\d{8}$/.test(d)) return "+61" + d.slice(1);
    if (/^614\d{8}$/.test(d)) return "+" + d;
    if (/^4\d{8}$/.test(d)) return "+61" + d;
    return "";
  }
  function mobileShow(e164) {
    var d = String(e164 || "").replace(/[^0-9]/g, "");
    if (/^614\d{8}$/.test(d)) d = "0" + d.slice(2);
    return /^04\d{8}$/.test(d) ? d.slice(0, 4) + " " + d.slice(4, 7) + " " + d.slice(7) : String(e164 || "");
  }
  function cleanName(raw) { return String(raw || "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 60); }
  function nameGuess(ctx) {
    var u = ctx && ctx.user, m = (u && u.user_metadata) || {};
    var n = cleanName(m.full_name || m.name || "");
    if (n) return n;
    var mine = ((ctx && ctx.staff) || []).filter(function (s) { return s && s.display_name; })[0];
    n = cleanName(mine && mine.display_name);
    return /^(manager|owner|host)$/i.test(n) ? "" : n;
  }

  /* A NEW prospect login that has not saved its own name and mobile yet (Dean, 11 Nov 2026, INBOX 243/248): the
     billing Worker marks it vp_details_due at setup and vp_details_at once /account/my-name has both. Its mobile may
     already be on the login (from the setup, or the short link), so it is asked for its NAME only, pre-filled. */
  function detailsDue(ctx) {
    var m = (ctx && ctx.user && ctx.user.user_metadata) || {};
    return m.vp_details_due === true && !m.vp_details_at;
  }
  /* Who sees it: a venue login, signed in, with no mobile on it (or a new prospect login whose details are not in
     yet), that has not said "carry on" this sign-in. */
  function wants(ctx, storage, shift) {
    if (!ctx || !ctx.authed || ctx.isAdmin || ctx.scope !== "staff" || !ctx.user || !ctx.user.id) return false;
    if (ctx.user.phone && !detailsDue(ctx)) return false;
    var later = null; try { later = (storage || root.localStorage).getItem(LATER + ctx.user.id); } catch (e) {}
    return later === null || later !== "shift:" + shiftNow(shift);
  }

  /* The mark row at the top of each of these screens, the same one the sign-in page shows. */
  function logoRow(doc, el, box) {
  /* The same mark as the sign-in page above it, so this reads as the next step of signing in. */
  var logo = el("div", "display:flex;align-items:center;justify-content:center;gap:11px;margin:0 0 18px");
  /* The 1 Nov 2026 logo, the lowercase wordmark with the pink triangle in the a (it was the old
     outline triangle with the word set beside it). The drawing below is written in by
     tools/sync-brand-mark.py from venueplay/brand/vp-mark.svg, and parsed as SVG, never as HTML. A
     browser without DOMParser gets the word in text instead. */
  var WORDMARK = '<svg xmlns="http://www.w3.org/2000/svg" width="148" height="30" viewBox="-1 -729 4676 936" fill="none" role="img" aria-label="venueplay" style="display:block;color:#FFFFFF;overflow:visible" data-vp-mark="wordmark"><path fill="currentColor" d="M198 -0L-1 -489L185 -489L312 -77L241 -77L367 -489L551 -489L352 -0L198 -0ZM821 11Q739 11 676 -22Q613 -54 577 -112Q541 -170 541 -245Q541 -319 576 -376Q611 -434 672 -468Q732 -501 808 -501Q882 -501 940 -470Q997 -438 1030 -382Q1062 -327 1062 -256Q1062 -241 1060 -226Q1059 -210 1054 -190L623 -188L623 -300L985 -303L907 -254Q906 -295 895 -322Q884 -348 863 -362Q842 -376 810 -376Q777 -376 753 -360Q729 -344 716 -315Q703 -286 703 -245Q703 -203 717 -174Q731 -144 757 -129Q783 -114 821 -114Q857 -114 884 -126Q912 -138 934 -163L1025 -72Q989 -31 938 -10Q886 11 821 11ZM1429 -0L1429 -276Q1429 -310 1409 -330Q1389 -349 1358 -349Q1337 -349 1320 -340Q1304 -331 1295 -315Q1286 -299 1286 -276L1218 -308Q1218 -367 1244 -410Q1270 -452 1316 -476Q1361 -499 1419 -499Q1472 -499 1514 -474Q1555 -450 1579 -409Q1603 -368 1603 -316L1603 -0L1429 -0ZM1112 -0L1112 -489L1286 -489L1286 -0L1112 -0ZM1903 11Q1834 11 1780 -16Q1727 -44 1696 -94Q1666 -143 1666 -206L1666 -489L1840 -489L1840 -206Q1840 -186 1848 -171Q1856 -156 1870 -148Q1884 -140 1903 -140Q1931 -140 1948 -158Q1966 -176 1966 -206L1966 -489L2140 -489L2140 -206Q2140 -142 2110 -93Q2080 -44 2026 -16Q1973 11 1903 11ZM2460 11Q2378 11 2315 -22Q2252 -54 2216 -112Q2180 -170 2180 -245Q2180 -319 2215 -376Q2250 -434 2310 -468Q2371 -501 2447 -501Q2521 -501 2578 -470Q2636 -438 2668 -382Q2701 -327 2701 -256Q2701 -241 2700 -226Q2698 -210 2693 -190L2262 -188L2262 -300L2624 -303L2546 -254Q2545 -295 2534 -322Q2523 -348 2502 -362Q2481 -376 2449 -376Q2416 -376 2392 -360Q2368 -344 2355 -315Q2342 -286 2342 -245Q2342 -203 2356 -174Q2370 -144 2396 -129Q2422 -114 2460 -114Q2496 -114 2524 -126Q2551 -138 2573 -163L2664 -72Q2628 -31 2576 -10Q2525 11 2460 11ZM3042 10Q2995 10 2955 -7Q2915 -24 2889 -54Q2863 -83 2857 -122L2857 -360Q2863 -399 2890 -430Q2916 -462 2956 -480Q2995 -499 3042 -499Q3113 -499 3167 -466Q3221 -434 3252 -376Q3282 -318 3282 -244Q3282 -171 3252 -114Q3221 -56 3167 -23Q3113 10 3042 10ZM2751 207L2751 -489L2925 -489L2925 -366L2896 -248L2921 -129L2921 207L2751 207ZM3009 -145Q3038 -145 3060 -158Q3082 -171 3094 -194Q3106 -216 3106 -245Q3106 -274 3094 -296Q3082 -318 3060 -331Q3038 -344 3010 -344Q2983 -344 2961 -332Q2939 -319 2927 -296Q2915 -274 2915 -245Q2915 -216 2927 -194Q2939 -171 2960 -158Q2982 -145 3009 -145ZM3338 -0L3338 -729L3512 -729L3512 -0L3338 -0ZM4331 1L4135 -489L4321 -489L4441 -86L4368 -86L4489 -489L4675 -489L4474 1L4331 1ZM4215 207L4360 -112L4474 1L4390 207L4215 207ZM3802 10Q3734 10 3681 -23Q3628 -56 3598 -114Q3568 -171 3568 -244Q3568 -318 3598 -376Q3628 -434 3681 -466Q3734 -499 3802 -499Q3848 -499 3886 -482Q3924 -466 3948 -436Q3973 -406 3978 -368L3978 -122Q3973 -83 3948 -54Q3924 -24 3886 -7Q3848 10 3802 10ZM3721 -113C3721 -107 3724 -102 3729 -99C3734 -96 3740 -96 3745 -99L3966 -231C3971 -234 3974 -239 3974 -245C3974 -251 3971 -256 3966 -259L3745 -391C3740 -394 3734 -394 3729 -391C3724 -388 3721 -383 3721 -377L3721 -113ZM3928 -0L3928 -131L3978 -140L3978 -360L3928 -369L3928 -489L4099 -489L4099 -0L3928 -0Z"/><path fill="#FF1F8E" d="M3720 -113C3720 -107 3724 -101 3729 -98C3734 -95 3741 -95 3746 -98L3966 -231C3971 -234 3975 -239 3975 -245C3975 -251 3971 -256 3966 -259L3746 -392C3741 -395 3734 -395 3729 -392C3724 -389 3720 -383 3720 -377L3720 -113Z"/></svg>';
  var wm = null;
  try {
    var P = (typeof DOMParser !== "undefined") ? DOMParser : null;
    var parsed = P ? new P().parseFromString(WORDMARK, "image/svg+xml") : null;
    var svgEl = parsed && parsed.documentElement;
    if (svgEl && svgEl.nodeName === "svg" && doc.importNode) wm = doc.importNode(svgEl, true);
  } catch (e) { wm = null; }
  if (wm) logo.appendChild(wm);
  else logo.appendChild(el("span", "font-family:" + HEAD + ";font-weight:800;font-size:22px;color:#FFFFFF", "venueplay"));
  box.appendChild(logo);
  }

  function open(ctx, deps) {
    deps = deps || {};
    var doc = deps.doc || root.document, storage = deps.storage || root.localStorage;
    var fetchFn = deps.fetch || (root.fetch && root.fetch.bind(root));
    var client = deps.client;
    var done = typeof deps.onDone === "function" ? deps.onDone : function () {};
    var v = (ctx && ctx.venue) || {};

    function el(tag, css, text) { var e = doc.createElement(tag); if (css) e.setAttribute("style", css); if (text != null) e.textContent = text; return e; }
    function saveName(name) {
      if (!client || !client.auth || !fetchFn) return Promise.resolve({ error: "offline" });
      return client.auth.getSession().then(function (r) {
        var tok = (r && r.data && r.data.session && r.data.session.access_token) || "";
        return fetchFn(BILLING_API + "/account/my-name", { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tok },
          body: JSON.stringify({ name: name }) }).then(function (res) { return res.json().catch(function () { return {}; }); })
          .then(function (j) {
            /* The Worker wrote vp_details_at on the login: a fresh session carries it, so a reload in this sign-in does
               not show the welcome screen again (the stored session's user is the one from the sign-in). */
            if (j && j.details_done && typeof client.auth.refreshSession === "function") {
              try { return Promise.resolve(client.auth.refreshSession()).then(function () { return j; }, function () { return j; }); } catch (e) { return j; }
            }
            return j;
          });
      }).catch(function () { return { error: "offline" }; });
    }

    var old = doc.getElementById("vpAboutYou"); if (old && old.parentNode) old.parentNode.removeChild(old);
    var shell = el("div", "position:fixed;top:0;left:0;right:0;bottom:0;z-index:9100;overflow-y:auto;background:#0A0A0B;" + FONT + ";color:" + C.text + ";padding:0 16px;box-sizing:border-box");
    shell.id = "vpAboutYou"; shell.setAttribute("role", "dialog"); shell.setAttribute("aria-modal", "true"); shell.setAttribute("aria-labelledby", "vpAyTitle");
    var box = el("div", "max-width:420px;margin:0 auto;padding:9vh 0 40px");
    shell.appendChild(box);
    logoRow(doc, el, box);
    var title = el("h1", "margin:0 0 10px;font-family:Anton,sans-serif;font-weight:400;text-transform:uppercase;font-size:32px;line-height:1.05;color:#FFFFFF;text-align:center", "You're in");
    title.id = "vpAyTitle";
    /* THE MOBILE IS ALREADY ON THE LOGIN (a new prospect whose number came with the setup, or who signed in by text
       code from the short link): only their name, pre-filled, to confirm (Dean, 11 Nov 2026, INBOX 248). */
    var haveMobile = !!(ctx && ctx.user && ctx.user.phone);
    var sub = el("p", "margin:0 0 22px;font-size:15px;line-height:1.55;color:" + C.muted + ";text-align:center",
      haveMobile ? "Welcome to venueplay" + (v.name ? " at " + v.name : "") + ". Just check your name, then you're done."
        : "Welcome to venueplay" + (v.name ? " at " + v.name : "") + ". Two quick things, then you're done: your name, and the mobile you'll sign in with from now on.");
    sub.id = "vpAySub";
    box.appendChild(title); box.appendChild(sub);
    var card = el("div", "background:" + C.ink2 + ";border:1px solid " + C.line + ";border-radius:16px;padding:22px 20px");
    box.appendChild(card);

    var form = el("div", ""); form.id = "vpAyForm"; card.appendChild(form);
    var nl = el("label", LABEL, "Your name"); nl.setAttribute("for", "vpAyName");
    var name = el("input", INPUT); name.id = "vpAyName"; name.setAttribute("type", "text"); name.setAttribute("autocomplete", "name"); name.setAttribute("maxlength", "60"); name.setAttribute("placeholder", "First and last name");
    name.value = nameGuess(ctx);
    var ml = el("label", LABEL, "Your mobile"); ml.setAttribute("for", "vpAyMobile");
    var mobile = el("input", INPUT); mobile.id = "vpAyMobile"; mobile.setAttribute("type", "tel"); mobile.setAttribute("inputmode", "tel"); mobile.setAttribute("autocomplete", "tel"); mobile.setAttribute("placeholder", "0400 000 000");
    var send = el("button", BTN_PINK, "Text me a code"); send.id = "vpAySend"; send.setAttribute("type", "button");
    var why = el("p", "margin:12px 0 0;font-size:13px;line-height:1.5;color:" + C.faint, "We text a code to check it's yours. It only goes on your login once you type that code in.");
    form.appendChild(nl); form.appendChild(name); form.appendChild(ml); form.appendChild(mobile); form.appendChild(send); form.appendChild(why);
    var mobileNote = null;
    if (haveMobile) {
      ml.style.display = "none"; mobile.style.display = "none"; mobile.value = mobileShow(ctx.user.phone);
      mobileNote = el("p", "margin:0 0 16px;font-size:14px;line-height:1.5;color:" + C.muted, "You'll sign in with " + mobileShow(ctx.user.phone) + ". We'll text you a code each time.");
      mobileNote.id = "vpAyMobileNote";
      form.insertBefore(mobileNote, send);
      send.textContent = "That's me"; send.id = "vpAyName1";
      why.style.display = "none";
    }

    var codeWrap = el("div", "display:none"); codeWrap.id = "vpAyCodeWrap"; card.appendChild(codeWrap);
    var cl = el("label", LABEL, "The 6-digit code we texted you"); cl.setAttribute("for", "vpAyCode");
    var code = el("input", INPUT + ";font:700 24px/1.2 'JetBrains Mono',ui-monospace,monospace;text-align:center;letter-spacing:.3em"); code.id = "vpAyCode";
    code.setAttribute("inputmode", "numeric"); code.setAttribute("autocomplete", "one-time-code"); code.setAttribute("maxlength", "6"); code.setAttribute("placeholder", "------");
    var verify = el("button", BTN_PINK, "Confirm"); verify.id = "vpAyVerify"; verify.setAttribute("type", "button");
    var sentTo = el("p", "margin:12px 0 0;font-size:13px;line-height:1.5;color:" + C.faint, ""); sentTo.id = "vpAySentTo";
    var links = el("div", "display:flex;flex-wrap:wrap;gap:8px 18px;margin-top:14px");
    function linkBtn(id, text) { var b = el("button", "background:none;border:none;padding:4px 0;color:" + C.pinkSoft + ";font:600 13.5px/1.4 Manrope,system-ui,sans-serif;text-decoration:underline;cursor:pointer", text); b.id = id; b.setAttribute("type", "button"); return b; }
    var again = linkBtn("vpAyAgain", "Change the number");
    var later = linkBtn("vpAyLater", "Code not arriving? Carry on for now");
    links.appendChild(again); links.appendChild(later);
    codeWrap.appendChild(cl); codeWrap.appendChild(code); codeWrap.appendChild(verify); codeWrap.appendChild(sentTo); codeWrap.appendChild(links);

    var msg = el("p", "margin:12px 0 0;font-size:14px;line-height:1.5;color:" + C.pinkSoft + ";min-height:1px", ""); msg.id = "vpAyMsg"; msg.setAttribute("role", "status");
    card.appendChild(msg);
    var takenWrap = el("div", "display:none;flex-wrap:wrap;gap:8px 18px;margin-top:10px"); takenWrap.id = "vpAyTaken";
    var other = linkBtn("vpAyOther", "Use a different mobile");
    var takenLater = linkBtn("vpAyTakenLater", "Carry on for now");
    takenWrap.appendChild(other); takenWrap.appendChild(takenLater); card.appendChild(takenWrap);
    doc.body.appendChild(shell);

    var pending = "", sending = false, verifying = false;
    function finish(how) { if (shell.parentNode) shell.parentNode.removeChild(shell); done(how); }

    function ask() {
      var n = cleanName(name.value), ph = mobileE164(mobile.value);
      if (!n) { msg.textContent = "Pop your name in first."; return Promise.resolve(false); }
      if (!ph) { msg.textContent = mobile.value ? "That mobile number doesn\u2019t look right. An Australian mobile starts 04 and has 10 digits." : "Pop your mobile in so we can text you a code."; return Promise.resolve(false); }
      if (sending) return Promise.resolve(false);
      sending = true; send.disabled = true; send.textContent = "Sending..."; msg.textContent = "";
      return client.auth.updateUser({ phone: ph, data: { full_name: n } }).then(function (r) {
        sending = false; send.disabled = false; send.textContent = "Text me a code";
        if (r && r.error) {
          var m = String(r.error.message || "") + " " + String(r.error.code || "");
          /* ONE PERSON, TWO VENUES (Dean, 29 Oct 2026): a host at two pubs, a group owner. Putting this venue on
             their other login is done by us for now (a login change is not rushed); the screen says so kindly
             and offers the two ways on: use a different mobile here, or carry on and sort it later. */
          var taken = /already|registered|exists/i.test(m);
          msg.textContent = taken
            ? "That mobile already signs in to another venueplay venue. If it's yours, we can put " + (v.name || "this venue") + " on the same sign-in so you can switch between them: call us or email support@venueplay.com.au. Or use a different mobile for " + (v.name || "this venue") + ". " + SUPPORT_HOURS_LINE
            : "We couldn't text that number just now. Check it and try again.";
          takenWrap.style.display = taken ? "flex" : "none";
          return false;
        }
        pending = ph;
        form.style.display = "none"; codeWrap.style.display = "block";
        sentTo.textContent = "We sent it to " + mobileShow(ph) + ". It can take a minute.";
        try { code.focus(); } catch (e) {}
        return true;
      }, function () { sending = false; send.disabled = false; send.textContent = "Text me a code"; msg.textContent = "We couldn't text that number just now. Check it and try again."; return false; });
    }
    function confirmCode() {
      var c = String(code.value || "").replace(/[^0-9]/g, "");
      if (c.length !== 6) { msg.textContent = "Type the 6-digit code from the text."; return Promise.resolve(false); }
      if (verifying) return Promise.resolve(false);
      verifying = true; verify.disabled = true; verify.textContent = "Checking..."; msg.textContent = "";
      return client.auth.verifyOtp({ phone: pending, token: c, type: "phone_change" }).then(function (r) {
        verifying = false; verify.disabled = false; verify.textContent = "Confirm";
        var u = r && r.data && r.data.user;
        if (!r || r.error || !u || !u.phone) { msg.textContent = "That code didn't match. Check the text and try again."; return false; }
        if (ctx.user) ctx.user.phone = String(u.phone);
        var n = cleanName(name.value);
        return saveName(n).then(function (sr) {
          if (sr && sr.details_done) { try { ctx.user.user_metadata = Object.assign({}, ctx.user.user_metadata || {}, { full_name: n, vp_details_at: new Date().toISOString() }); } catch (e) {} }
          showDone(String(u.phone), n); return true; });
      }, function () { verifying = false; verify.disabled = false; verify.textContent = "Confirm"; msg.textContent = "That code didn't match. Check the text and try again."; return false; });
    }
    function showDone(phone, n) {
      while (card.firstChild) card.removeChild(card.firstChild);
      title.textContent = "All set" + (n ? ", " + n.split(" ")[0] : "");
      sub.textContent = "From now on, sign in with " + mobileShow(phone) + " and we'll text you a code. Nothing to remember.";
      var go = el("button", BTN_PINK, "Let's go"); go.id = "vpAyGo"; go.setAttribute("type", "button");
      go.addEventListener("click", function () { finish("done"); });
      card.appendChild(go);
      try { go.focus(); } catch (e) {}
    }
    function carryOn() {
      var n = cleanName(name.value);
      try { storage.setItem(LATER + ctx.user.id, "shift:" + shiftNow(deps.shift)); } catch (e) {}
      return saveName(n).then(function () { finish("later"); return true; });
    }

    function nameOnly() {
      var n = cleanName(name.value);
      if (!n) { msg.textContent = "Pop your name in first."; return Promise.resolve(false); }
      if (sending) return Promise.resolve(false);
      sending = true; send.disabled = true; send.textContent = "Saving..."; msg.textContent = "";
      return saveName(n).then(function (r) {
        sending = false; send.disabled = false; send.textContent = "That's me";
        if (!r || r.error || !r.ok) { msg.textContent = "That didn't save just now. Try again."; return false; }
        try { ctx.user.user_metadata = Object.assign({}, ctx.user.user_metadata || {}, { full_name: n, vp_details_at: new Date().toISOString() }); } catch (e) {}
        showDone(String(ctx.user.phone), n);
        return true;
      });
    }
    send.addEventListener("click", haveMobile ? nameOnly : ask);
    verify.addEventListener("click", confirmCode);
    again.addEventListener("click", function () { pending = ""; codeWrap.style.display = "none"; form.style.display = "block"; code.value = ""; msg.textContent = ""; try { mobile.focus(); } catch (e) {} });
    later.addEventListener("click", carryOn);
    other.addEventListener("click", function () { mobile.value = ""; msg.textContent = ""; takenWrap.style.display = "none"; try { mobile.focus(); } catch (e) {} });
    takenLater.addEventListener("click", carryOn);
    mobile.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); ask(); } });
    name.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (haveMobile) { nameOnly(); return; } try { mobile.focus(); } catch (x) {} } });
    code.addEventListener("input", function () { code.value = String(code.value || "").replace(/\D/g, "").slice(0, 6); msg.textContent = ""; });
    code.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); confirmCode(); } });
    try { (name.value && !haveMobile ? mobile : name).focus(); } catch (e) {}

    return { el: shell, ask: haveMobile ? nameOnly : ask, nameOnly: nameOnly, confirmCode: confirmCode, carryOn: carryOn };
  }

  /* ========================================================================================================
     "YOUR EMAIL": the backup way in, saved by the person it belongs to (Dean, 5 Nov 2026, items 63 to 65).

     "There shouldn't be anyone without an email." A manager adds a host with a NAME and MOBILE only, never an
     address; the host adds their own, here, at their first sign-in (after their mobile is on the login), and
     can change it later from "My email" in the console header. It is one optional step: "Not now" lets them in
     and it is asked again at the next sign-in, never re-asked once an address is saved, and never by email.

     WHERE IT GOES. Onto THIS login only, through Auth's own email change (updateUser): Auth emails a link to the
     address they typed and the address only becomes the login's email once that link is tapped. So a typo, or
     someone else's address, never ends up as the place a sign-in link is sent. The sign-in page's email backup
     (Worker POST /auth/email-backup) takes a mobile and sends ONLY to an email saved this way.
     It is not the marketing opt-in: that stays its own tick, elsewhere. Every word is set with textContent. */
  var LATER_EMAIL = "vpAboutEmailLater:";
  /* A PLACEHOLDER IS NO EMAIL (review 12 Dec 2026, S1). A host sign-up login and a quick sign-up login carry a never-mailed
     placeholder on this domain (the Worker's VPQ_PLACEHOLDER_DOMAIN). It is never shown, it does not count as their email
     (so they are still asked for a real backup), and because live Auth's "Secure email change" needs the OLD address to
     confirm too, a real email goes onto such a login only through the Worker (/account/email-start and /account/email-confirm:
     a code to the new address, then the Worker sets it), never updateUser here. */
  var PH_DOMAIN = "phone.venueplay.com.au";
  function isPlaceholder(e) { var x = String(e || "").trim().toLowerCase(); return x.slice(-(PH_DOMAIN.length + 1)) === "@" + PH_DOMAIN; }
  function realEmail(e) { return isPlaceholder(e) ? "" : String(e || ""); }
  function cleanEmail(raw) { var e = String(raw || "").trim().toLowerCase(); return (e.length <= 200 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(e)) ? e : ""; }
  /* Who is asked: a venue login, signed in, WITH a mobile (a login without one is asked for it first), with no
     email on it and none waiting to be confirmed, that has not said "not now" this sign-in. */
  function wantsEmail(ctx, storage, shift) {
    if (!ctx || !ctx.authed || ctx.isAdmin || ctx.scope !== "staff" || !ctx.user || !ctx.user.id) return false;
    if (!ctx.user.phone || realEmail(ctx.user.email) || ctx.user.new_email) return false;
    var later = null; try { later = (storage || root.localStorage).getItem(LATER_EMAIL + ctx.user.id); } catch (e) {}
    return later === null || later !== "shift:" + shiftNow(shift);
  }
  function openEmail(ctx, deps) {
    deps = deps || {};
    var doc = deps.doc || root.document, storage = deps.storage || root.localStorage, client = deps.client;
    var done = typeof deps.onDone === "function" ? deps.onDone : function () {};
    var editing = !!deps.edit;
    var have = realEmail(ctx && ctx.user && ctx.user.email);
    var viaCode = !!(ctx && ctx.user && isPlaceholder(ctx.user.email));   // the Worker's code route, never updateUser
    function el(tag, css, text) { var e = doc.createElement(tag); if (css) e.setAttribute("style", css); if (text != null) e.textContent = text; return e; }
    var old = doc.getElementById("vpAboutEmail"); if (old && old.parentNode) old.parentNode.removeChild(old);
    var shell = el("div", "position:fixed;top:0;left:0;right:0;bottom:0;z-index:9100;overflow-y:auto;background:#0A0A0B;" + FONT + ";color:" + C.text + ";padding:0 16px;box-sizing:border-box");
    shell.id = "vpAboutEmail"; shell.setAttribute("role", "dialog"); shell.setAttribute("aria-modal", "true"); shell.setAttribute("aria-labelledby", "vpAeTitle");
    var box = el("div", "max-width:420px;margin:0 auto;padding:9vh 0 40px");
    shell.appendChild(box);
    logoRow(doc, el, box);
    var title = el("h1", "margin:0 0 10px;font-family:Anton,sans-serif;font-weight:400;text-transform:uppercase;font-size:32px;line-height:1.05;color:#FFFFFF;text-align:center", editing ? "Your email" : "One more thing");
    title.id = "vpAeTitle";
    var sub = el("p", "margin:0 0 22px;font-size:15px;line-height:1.55;color:" + C.muted + ";text-align:center",
      editing ? "This is where a sign-in link goes if your text code ever doesn't arrive." : "Add your email so you can still get in if your text code ever doesn't arrive. It's only used for that.");
    sub.id = "vpAeSub";
    box.appendChild(title); box.appendChild(sub);
    var card = el("div", "background:" + C.ink2 + ";border:1px solid " + C.line + ";border-radius:16px;padding:22px 20px");
    box.appendChild(card);
    var form = el("div", ""); form.id = "vpAeForm"; card.appendChild(form);
    var l = el("label", LABEL, "Your email (optional)"); l.setAttribute("for", "vpAeEmail");
    var inp = el("input", INPUT); inp.id = "vpAeEmail"; inp.setAttribute("type", "email"); inp.setAttribute("inputmode", "email"); inp.setAttribute("autocomplete", "email"); inp.setAttribute("maxlength", "200"); inp.setAttribute("placeholder", "you@example.com");
    inp.value = have;
    var save = el("button", BTN_PINK, "Save my email"); save.id = "vpAeSave"; save.setAttribute("type", "button");
    var msg = el("p", "margin:12px 0 0;font-size:14px;line-height:1.5;color:" + C.pinkSoft + ";min-height:1px", ""); msg.id = "vpAeMsg"; msg.setAttribute("role", "status");
    var skip = el("button", "background:none;border:none;padding:10px 0 0;color:" + C.pinkSoft + ";font:600 13.5px/1.4 Manrope,system-ui,sans-serif;text-decoration:underline;cursor:pointer", editing ? "Close" : "Not now");
    skip.id = "vpAeSkip"; skip.setAttribute("type", "button");
    form.appendChild(l); form.appendChild(inp); form.appendChild(save); form.appendChild(msg); form.appendChild(skip);
    doc.body.appendChild(shell);

    var saving = false;
    function finish(how) { if (shell.parentNode) shell.parentNode.removeChild(shell); done(how); }
    function ask() {
      var addr = cleanEmail(inp.value);
      if (!addr) { msg.textContent = inp.value ? "That doesn't look like an email. Check it and try again." : "Type your email, or tap Not now."; return Promise.resolve(false); }
      if (addr === have) { msg.textContent = "That's the email we already have."; return Promise.resolve(false); }
      if (saving) return Promise.resolve(false);
      if (!client || !client.auth) { msg.textContent = "We couldn't save that just now. Try again in a minute."; return Promise.resolve(false); }
      saving = true; save.disabled = true; save.textContent = "Saving..."; msg.textContent = "";
      if (viaCode) return byCode(addr);
      return client.auth.updateUser({ email: addr }, { emailRedirectTo: ((root.location && root.location.origin) || "") + "/app/" }).then(function (r) {
        saving = false; save.disabled = false; save.textContent = "Save my email";
        /* One kind sentence for every refusal. It does not say whether the address is used on another login. */
        if (r && r.error) { msg.textContent = "We couldn't save that email. Check it, or try another."; return false; }
        if (ctx && ctx.user) ctx.user.new_email = addr;   // waiting to be confirmed: not asked again this sign-in
        while (card.firstChild) card.removeChild(card.firstChild);
        title.textContent = "Check your inbox";
        sub.textContent = "We've sent a link to " + addr + ". Tap it to confirm, and that's your backup way in. If it doesn't show up, check your junk folder.";
        var go = el("button", BTN_PINK, "Let's go"); go.id = "vpAeGo"; go.setAttribute("type", "button");
        go.addEventListener("click", function () { finish("saved"); });
        card.appendChild(go);
        try { go.focus(); } catch (e) {}
        return true;
      }, function () { saving = false; save.disabled = false; save.textContent = "Save my email"; msg.textContent = "We couldn't save that just now. Try again in a minute."; return false; });
    }
    /* The placeholder login's way (S3): a code to the new address, typed here, then the Worker sets it. */
    function post(path, body) {
      return Promise.resolve(client.auth.getSession()).then(function (r) {
        var tok = r && r.data && r.data.session && r.data.session.access_token;
        var f = deps.fetch || root.fetch;
        return f(BILLING_API + path, { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + (tok || "") }, body: JSON.stringify(body) })
          .then(function (x) { return x.json().catch(function () { return {}; }).then(function (j) { j._status = x.status; return j; }); });
      });
    }
    function byCode(addr) {
      return post("/account/email-start", { email: addr }).then(function (j) {
        saving = false; save.disabled = false; save.textContent = "Save my email";
        if (!j || !j.ok || !j.start) { msg.textContent = (j && j.error) || "We couldn't save that email. Check it, or try another."; return false; }
        var start = j.start;
        while (card.firstChild) card.removeChild(card.firstChild);
        title.textContent = "Check your inbox";
        sub.textContent = "We've sent a 6-digit code to " + addr + ". Type it here. If it doesn't show up, check your junk folder.";
        var c = el("input", INPUT); c.id = "vpAeCode"; c.setAttribute("inputmode", "numeric"); c.setAttribute("autocomplete", "one-time-code"); c.setAttribute("maxlength", "6"); c.setAttribute("placeholder", "------");
        var ok = el("button", BTN_PINK, "Check my code"); ok.id = "vpAeCheck"; ok.setAttribute("type", "button");
        var m2 = el("p", "margin:12px 0 0;font-size:14px;line-height:1.5;color:" + C.pinkSoft + ";min-height:1px", ""); m2.id = "vpAeCodeMsg"; m2.setAttribute("role", "status");
        card.appendChild(c); card.appendChild(ok); card.appendChild(m2);
        ok.addEventListener("click", function () {
          var code = String(c.value || "").replace(/\D/g, "");
          if (code.length !== 6) { m2.textContent = "Type the 6 numbers from the email."; return; }
          ok.disabled = true;
          post("/account/email-confirm", { start: start, code: code }).then(function (r) {
            ok.disabled = false;
            if (!r || !r.ok) { m2.textContent = (r && r.error) || "That did not go through. Try again."; return; }
            if (ctx && ctx.user) ctx.user.email = addr;
            try { if (client.auth.refreshSession) client.auth.refreshSession(); } catch (e) {}
            finish("saved");
          }, function () { ok.disabled = false; m2.textContent = "We couldn't reach venueplay just then. Try again."; });
        });
        try { c.focus(); } catch (e) {}
        return true;
      }, function () { saving = false; save.disabled = false; save.textContent = "Save my email"; msg.textContent = "We couldn't save that just now. Try again in a minute."; return false; });
    }
    function notNow() {
      if (!editing && ctx && ctx.user) { try { storage.setItem(LATER_EMAIL + ctx.user.id, "shift:" + shiftNow(deps.shift)); } catch (e) {} }
      finish("later"); return Promise.resolve(true);
    }
    save.addEventListener("click", ask);
    skip.addEventListener("click", notNow);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); ask(); } });
    try { inp.focus(); } catch (e) {}
    return { el: shell, ask: ask, notNow: notNow };
  }

  root.VPAboutYou = { open: open, wants: wants, detailsDue: detailsDue, wantsEmail: wantsEmail, openEmail: openEmail, cleanEmail: cleanEmail, isPlaceholder: isPlaceholder, LATER_EMAIL: LATER_EMAIL, mobileE164: mobileE164, mobileShow: mobileShow, cleanName: cleanName, LATER: LATER };
})(typeof window !== "undefined" ? window : this);
