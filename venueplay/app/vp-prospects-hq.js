/* ============================================================================
   HQ > PROSPECTS (Dean, 29 Oct 2026). Loaded by app/hq.html with one line.

   "Can we please put the prospects into HQ as a tab somewhere? ... if they haven't signed up they're
   not gonna sign up on the active list are they? And maybe we should have something that is like a
   follow-up on those ones like if they haven't accessed it within like ... three days it flags the
   venue ... so then we can actually give the person a call ... if it does have a phone number."

   A prospect is a venue set up by HQ's Set up a prospect or by the prospect autopilot (migration 125,
   vp_prospects) that has not signed up yet. The billing Worker decides both halves on every read
   (POST /admin/prospects, owner or accounts only): who is still a prospect (no card, not comp, not
   invoiced, not grouped, not archived) and who to ring:
     "Call requested"  they asked for a call in their reply: sales rings them, shown first
     "Call them"       nobody at the venue has signed in 3 days after setup (the Worker's
                       VPA_PROSPECT_FOLLOWUP_DAYS, the one place that number lives)
   "Called", with a note, stops the flag (POST /admin/prospect/called; Undo takes it back).
   A prospect who adds their card drops off this list and hq.html shows them with the active venues:
   hq.html leaves out of its Venues list and headline count every venue isProspect() names here, and
   draws them again when this file fires "vp-prospects".

   It owns its pane (#paneProspects) and its tab's count; hq.html's own pane switcher shows and hides
   the pane like any other ("prospects" is in its PANES). Kept apart from the help desk on purpose.
   WHERE EACH ONE IS (29 Oct 2026, migration 127): a status chip on every card, from the Worker's own
   answer (vpaProspectStatus), never worked out here: Not signed in yet / Free month (X days left) /
   Card added / Paused / Cancelled, with the first sign-in and the free month's end. The last three days
   of a free month are highlighted. Card added venues come back in their own list (card_added): they are
   customers now, so isProspect() never names them and hq.html keeps them in Venues. Filter and sort by
   status here; the default order is the Worker's (who to ring first).
   VIEW AS (1 Nov 2026): every card with a venue row has View as, which calls hq.html's own viewAs (window.hqViewAs),
   the one the Venues row uses, so a prospect with no card opens as themselves exactly as a customer does.
   LAST ACTIVITY AND LOST (Dean, 11 Dec 2026): every card says when they were last active and what it was (the Worker's
   last_activity_at, worked out on every read). Prospects whose time has gone sit in a "Lost (N)" group at the very bottom,
   collapsed: never signed in 30+ days with no reply, paused 14+ days with no reply, or cancelled (the Worker decides, never
   this file). "Mark lost" and "Back to prospects" on the card (POST /admin/prospect/lost). A reply, a sign-in or a game
   brings one back up by itself. Nothing is deleted.
   House rules: no em dashes; a venue never sees this (HQ only, and the Worker answers HQ admins only).
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  var API = root.VP_PROSPECTS_API || "https://api.venueplay.com.au";
  /* expanded: the rows opened by their status chip (Dean, 4 Nov 2026: compact rows); editing: the row whose Edit details
     form is open; byId: every row the tab shows, for hq.html's one send button (it words the email and text from it). */
  var S = { data: null, held: [], ids: {}, byId: {}, open: null, editing: null, draftEdit: null, expanded: {}, loading: false, filter: "all", sort: "call", lostOpen: false };
  /* HOW LONG A SIGN-IN LINK LASTS (Dean, 10 Nov 2026, INBOX 154: 90 days, the same as player-data deletion). The
     billing Worker's VPA_LINK_DAYS is the one number: /admin/prospects answers it as link_days and every HQ line
     ("Start a fresh 90 days", its question and its answer) is written from linkDays(). LINK_DAYS is only what HQ
     says before that list has arrived; test-link-90-days.js holds it equal to the Worker's. */
  var LINK_DAYS = 90;
  function linkDays() { var n = S.data && Number(S.data.link_days); return n > 0 ? n : LINK_DAYS; }

  function prEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return doc.getElementById(id); }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  /* "Mon 26 Oct, 4:35pm", Brisbane (UTC+10 all year), worked out by hand so it reads the same everywhere. */
  function when(iso, withTime) {
    var t = Date.parse(iso || ""); if (!isFinite(t)) return "";
    var d = new Date(t + 10 * 3600000), h = d.getUTCHours(), m = d.getUTCMinutes();
    var day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()] + " " + d.getUTCDate() + " " + MON[d.getUTCMonth()];
    return withTime ? day + ", " + ((h % 12) || 12) + ":" + ("0" + m).slice(-2) + (h < 12 ? "am" : "pm") : day;
  }
  function ago(days) { return days <= 0 ? "today" : days === 1 ? "yesterday" : days + " days ago"; }

  /* ---- what one prospect row says, from what the Worker sent ---- */
  function flagHtml(p) { return flagCore(p) + leadHtml(p); }   // the lead badge rides with the flag (INBOX 412)
  function flagCore(p) {
    if (p.flag === "call_requested") return '<span class="badge prreq prflag">Call requested</span>';
    /* The yellow "Call them" only when there is a number to ring (Dean, 3 Nov 2026). The Worker only sends the
       flag with a phone now; this holds the same line if an older Worker still sends it without one. */
    if (p.flag === "no_sign_in" && p.tel) return '<span class="badge roll prflag">Call them</span>';
    return "";
  }
  /* WHERE THEY CAME FROM (INBOX 412): an account made from a per-lead link in a cold email. */
  function leadHtml(p) {
    return p.lead_source === "cold_email" ? '<span class="badge prlead" data-pr-lead="cold_email">Came from cold email</span>' : "";
  }
  /* DAY 21 (Dean, 10 Nov 2026, INBOX 129): from day 21 of their free month, the games they picked in the setup wizard
     and have not played, in the Worker's words (vpaDay21Flag, house order, musical bingo never "bingo"): "Bingo not
     played", "Picked trivia, bingo; played none", or with no wizard answer "No game played yet". HQ only: nothing is
     sent to the venue. Shown beside the status chip in the list, and as a line on the venue's details. */
  function day21Words(p) {
    var w = p && p.day21 && p.day21.words ? String(p.day21.words) : "";
    return w ? w.charAt(0).toUpperCase() + w.slice(1) : "";
  }
  function day21Html(p) {
    var w = day21Words(p);
    return w ? '<span class="badge prd21" data-pr-day21="1" title="Day ' + prEsc(p.day21.day) + ' of their free month">' + prEsc(w) + "</span>" : "";
  }
  /* ---- where the prospect is: the Worker says which (p.status), this only words it ---- */
  var STATUS = {
    not_signed_in: { label: "Not signed in yet", cls: "prst-none", rank: 0 },
    free_month: { label: "Free month", cls: "prst-free", rank: 1 },
    paused: { label: "Paused", cls: "prst-paused", rank: 2 },
    card_added: { label: "Card added", cls: "prst-card", rank: 3 },
    cancelled: { label: "Cancelled", cls: "prst-cancel", rank: 4 }
  };
  var FILTERS = ["all", "not_signed_in", "free_month", "last_days", "not_played", "card_added", "paused", "cancelled"];
  function statusOf(p) { return STATUS[p && p.status] ? p.status : "not_signed_in"; }
  function daysLeftText(n) {
    if (n == null) return "";
    if (n <= 0) return "ended";
    return n === 1 ? "last day" : n + " days left";
  }
  /* THE CHIP (Dean, 4 Nov 2026): "Not signed in · 5 days", "Free month · 12 days left". Short enough for a phone row. */
  var CHIP = { not_signed_in: "Not signed in", free_month: "Free month", paused: "Paused", card_added: "Card added", cancelled: "Cancelled" };
  function statusLabel(p) {
    var st = statusOf(p), t = CHIP[st];
    if (st === "not_signed_in") { var n = p.days_since_setup; if (n != null && isFinite(n)) t += " \u00b7 " + (n <= 0 ? "today" : n === 1 ? "1 day" : n + " days"); }
    if (st === "free_month" && p.days_left != null) t += " \u00b7 " + daysLeftText(p.days_left);
    /* "Cancelled 11 Nov" (Dean, 11 Nov 2026, INBOX 237: Bodalla Pub read as Paused): the day they pressed it, on the chip. */
    if (st === "cancelled" && p.cancelled_at) { var cw = when(p.cancelled_at).replace(/^\w+ /, ""); if (cw) t += " " + cw; }
    return t;
  }
  /* The chip is the row's button: it opens the details and actions, and closes them again. */
  function statusHtml(p) {
    var st = statusOf(p), open = !!S.expanded[p.venue_id];
    return '<button type="button" class="badge prst ' + STATUS[st].cls + (p.last_days && st === "free_month" ? " prst-last" : "") +
      '" data-pr-status="' + prEsc(st) + '" data-pr-toggle="' + prEsc(p.venue_id) + '" aria-expanded="' + (open ? "true" : "false") +
      '" title="' + (open ? "Hide" : "Show") + ' details and actions">' + prEsc(statusLabel(p)) + "</button>";
  }
  function firstSignInText(p) {
    if (p.first_signin_at) return when(p.first_signin_at, true);
    if (statusOf(p) === "not_signed_in") return "Not yet";
    return p.last_sign_in_at ? "Not recorded (last " + when(p.last_sign_in_at) + ")" : "Not recorded";
  }
  function freeMonthText(p) {
    var st = statusOf(p);
    if (p.free_month_ends_at) {
      var d = when(p.free_month_ends_at);
      if (st === "paused") return "Ended " + d + ", paused " + when(p.paused_at);
      /* Cancelled part way through: it stays on to the end date, then switches off (INBOX 191). */
      if (st === "cancelled" && p.on_until) return "Cancelled " + when(p.cancelled_at) + ", on until " + when(p.on_until);
      if (st === "free_month" && p.days_left != null && p.days_left > 0) return d + " (" + daysLeftText(p.days_left) + ")";
      return (Date.parse(p.free_month_ends_at) < Date.now() ? "Ended " : "") + d;
    }
    if (st === "not_signed_in") return "Starts at their first sign-in";
    if (st === "cancelled") return "Cancelled " + when(p.cancelled_at);
    return "Not recorded yet";
  }
  /* THE PRICE THEY GET (Dean, 7 Nov 2026: the offer needs the FIRST sign-in by its date). The Worker words it on its own
     clock (vpaProspectRateInfo): the rate they got once signed in, or "Gets $2.50 if they sign in by 30 November, else
     $3.00" while they have not. An older Worker sends no words. */
  /* WHY A FREE-MONTH VENUE SAID NO (Dean, 10 Nov 2026): the Worker's cancel_reason, from the same seven reasons and
     optional note as a paid cancel (VPA_CANCEL_REASONS). They may skip it: "Not given". */
  function whyHtml(p) {
    var c = p && p.cancel_reason;
    if (!c || !c.label) return '<span class="prnophone">Not given</span>';
    return prEsc(c.label) + (c.note ? '<div class="prnote" data-pr-whynote="1">&ldquo;' + prEsc(c.note) + "&rdquo;</div>" : "");
  }
  function rateText(p) { return (p && p.rate_words) ? String(p.rate_words) : "Not known yet"; }
  function phoneHtml(p) {
    if (p.phone && p.tel) return '<a class="prtel" href="' + prEsc(p.tel) + '">' + prEsc(p.phone) + "</a>";
    if (p.mobile && p.tel) return '<a class="prtel" href="' + prEsc(p.tel) + '">' + prEsc(p.mobile) + "</a>";
    return '<span class="prnophone">No phone, email them</span>';
  }
  function mobileHtml(p) {
    if (p.mobile) return prEsc(p.mobile);
    /* "None, so no texts" stays word for word (review 30 Nov 2026): no text goes to a sign-in phone. prnum keeps the
       number on one line at 390 px. */
    if (p.login_mobile) return '<span data-pr-loginmobile="1"><span class="prnophone">None, so no texts</span>. Their sign-in phone: <a class="prtel prnum" href="tel:' +
      prEsc(String(p.login_mobile).replace(/[^\d+]/g, "")) + '">' + prEsc(p.login_mobile) + "</a></span>";
    return '<span class="prnophone">None, so no texts</span>';
  }
  function welcomeText(w) {
    if (!w) return "Not recorded";
    if (w.status === "scheduled") return "Goes at " + when(w.send_at, true);
    if (w.status === "cancelled") return "Cancelled";
    if (w.status === "failed") return "Did not send";
    return "Sent " + when(w.send_at, true);
  }
  function signInText(p) {
    if (p.last_sign_in_at) return when(p.last_sign_in_at, true);
    return p.sign_in_known === false ? "Could not check just now" : "Never";
  }
  function sourceText(p) { return p.source === "autopilot" ? "Instantly autopilot" : (p.source === "self" ? "Signed up on the website" : "HQ"); }
  function siteHost(u) { return String(u || "").replace(/^https?:\/\/(www\.)?/i, "").replace(/\/.*$/, ""); }
  /* Edit details (Dean, 4 Nov 2026): name, email, mobile and phone, checked again by the Worker (POST /admin/prospect/update). */
  /* WHO MAY MOVE A SIGN-IN (audit 28 Dec A14-15 F2): a venue with a card on file has its email and mobile locked here for
     anyone but the HQ owner. The Worker refuses it anyway (403); this only saves a wasted Save. */
  function signinLocked(p) { return statusOf(p) === "card_added" && !!(S.data && S.data.my_role) && S.data.my_role !== "owner"; }
  function editHtml(p) {
    var lock = signinLocked(p), LOCKED = "This venue has a card on file, so only the HQ owner can change its sign-in email or mobile.";
    var f = function (id, label, val, type, hint, locked) {
      return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" type="' + type + '" value="' + prEsc(val || "") + '" autocomplete="off"' +
        (type === "tel" ? ' inputmode="tel" class="mono"' : "") + (locked ? ' disabled data-pr-locked="1"' : "") + ">" + (hint ? '<div class="note">' + (locked ? LOCKED : hint) + "</div>" : "") + "</div>";
    };
    return '<div class="predit" data-pr-editform="' + prEsc(p.venue_id) + '">' +
      f("prEdName", "Contact name", p.contact_name, "text", "") +
      f("prEdEmail", "Email", p.email, "email", "Their login. Changing it moves their sign-in to the new address, and any link sent to the old one stops working.", lock) +
      f("prEdMobile", "Mobile", p.mobile, "tel", "An Australian mobile, 04... It goes on the call list and gets the text follow-ups.", lock) +
      f("prEdPhone", "Phone to call", p.phone, "tel", lock && !p.mobile ? "A landline with its area code (02, 03, 07, 08). A mobile here is the HQ owner's to add, because their sign-in text would go to it." : "A mobile, or a landline with its area code (02, 03, 07, 08).") +
      '<div class="prerr" id="prEdErr" role="alert" hidden></div>' +
      '<div class="practs"><button type="button" class="btn pink sp" data-pr-edit-save="' + prEsc(p.venue_id) + '">Save details</button>' +
      '<button type="button" class="mini" data-pr-edit-close="1">Cancel</button></div></div>';
  }
  /* One chip per email we sent them (Dean, 16 Nov 2026): the Worker's words, never worked out here. Red = bounced / spam / did not send, green = signed in. */
  function chipsHtml(p) {
    var list = p.emails || [];
    if (!list.length) return "";
    return '<div class="prmails" data-pr-mails="1">' + list.map(function (m) {
      var tone = /^(bounced|complained|failed|cancelled)$/.test(m.state || "") ? " bad" : (m.state === "signed_in" ? " good" : (m.state === "opened" ? " open" : ""));
      return '<span class="prmail' + tone + '" data-pr-mail="' + prEsc(m.state || "") + '"><b>' + prEsc(m.label || "Email") + "</b> " + (m.at ? prEsc(when(m.at)) + ": " : "") + prEsc(m.words || "") + "</span>";
    }).join("") + "</div>";
  }
  /* The resend DRAFT: never sent by itself. Yes sends it, Edit changes the words first, No hides it for a week. */
  function draftHtml(p) {
    var d = p.resend_draft;
    if (!d) return "";
    var id = prEsc(p.venue_id), editing = S.draftEdit === p.venue_id;
    return '<div class="prdraft" data-pr-draft="' + prEsc(d.reason || "") + '"><div class="prdrafthead">' + prEsc(d.label || "DRAFT FOR DEAN") + "</div>" +
      '<div class="prdraftwhy">' + prEsc(d.why || "") + " It goes to " + prEsc(d.to || "") + " with a fresh sign-in button, only if you press Yes.</div>" +
      (editing ? '<textarea class="prdrafttext" id="prDraftText" rows="7">' + prEsc(d.text || "") + "</textarea>"
        : '<div class="prdrafttext">' + prEsc(d.text || "").replace(/\n/g, "<br>") + "</div>") +
      '<div class="practs"><button type="button" class="mini win" data-pr-draft-yes="' + id + '"' + (d.address_ok ? "" : " disabled") + ">Yes, send it</button>" +
      (editing ? "" : '<button type="button" class="mini" data-pr-draft-edit="' + id + '">Edit</button>') +
      '<button type="button" class="mini" data-pr-draft-no="' + id + '">No</button></div></div>';
  }
  function draftAct(t) {
    var yes = t.hasAttribute("data-pr-draft-yes"), id = t.getAttribute("data-pr-draft-yes") || t.getAttribute("data-pr-draft-no");
    var body = { venue_id: id, decision: yes ? "yes" : "no" };
    if (yes && S.draftEdit === id && $("prDraftText")) body.text = $("prDraftText").value;
    var was = t.textContent; t.disabled = true; t.textContent = yes ? "Sending..." : "Saving...";
    post("/admin/prospect/resend-draft", body).then(function (j) {
      if (j.error) { t.disabled = false; t.textContent = was; if (root.vpTell) root.vpTell(j.error); else t.title = j.error; return; }
      S.draftEdit = null; S.loading = false;
      load().then(function () { if (yes && root.vpTell) root.vpTell("Sent to " + (j.to || "them") + "."); });
    });
  }
  function cardHtml(p) {
    /* Card added is a customer, and Cancelled said no: neither gets a Called button unless they asked for a call. */
    var st = statusOf(p), done = st === "card_added" || (st === "cancelled" && p.flag !== "call_requested");
    var why = p.flag === "call_requested" ? "They asked us to call them." + (p.tel ? "" : " No number on file: reply to their email for one.")
      : (p.flag === "no_sign_in" && p.tel) ? "Nobody has signed in since they were set up " + ago(p.days_since_setup) + "." : "";
    /* No phone: never yellow. Say what happens instead (the autopilot drafts a follow-up email for Dean's yes). */
    var quietNoPhone = !p.tel && (p.email_follow_up || (p.flag === "no_sign_in"));
    var called = p.called
      ? '<div class="prcalled">Called ' + prEsc(when(p.called.at, true)) + (p.called.by ? " by " + prEsc(p.called.by) : "") +
        (p.called.note ? ': <span class="prnote">' + prEsc(p.called.note) + "</span>" : "") +
        ' <button type="button" class="mini" data-pr-undo="' + prEsc(p.venue_id) + '">Undo</button></div>'
      : "";
    var form = S.open === p.venue_id
      ? '<div class="prform"><label class="note" for="prNote">What was said (optional)</label>' +
        '<textarea id="prNote" maxlength="500" rows="2" placeholder="e.g. Spoke to Sam, trying it Friday"></textarea>' +
        '<div class="practs"><button type="button" class="btn pink sp" data-pr-save="' + prEsc(p.venue_id) + '">Save as called</button>' +
        '<button type="button" class="mini" data-pr-close="1">Cancel</button></div></div>'
      : S.editing === p.venue_id ? editHtml(p)
      : (function () {
          /* ONE SEND BUTTON (Dean, 4 Nov 2026): "Resend their account email" and "Resend sign-in link" looked the same.
             "Send them a new sign-in link" (hq.html hqSigninLink) emails it and, with a mobile, texts it too; the same
             link and end (only "Start a fresh 90 days" gives more time). Not after Cancel (they said no). View as is hq.html's own viewAs (window.hqViewAs). */
          var acts = (p.tel ? '<a class="mini prcall" href="' + prEsc(p.tel) + '">Call ' + prEsc(p.phone || p.mobile || "") + "</a>" : "") +
            (st !== "cancelled" ? '<button type="button" class="mini prsend" data-pr-signin="' + prEsc(p.venue_id) + '">Send their sign-in link again' +
              '<span class="prvia">' + (p.mobile ? "the same link, by email and text" : "the same link, email only, add a mobile to text it too") + "</span></button>" : "") +
            /* Dean, 6 Nov 2026: the ONLY way to give them more time, kept apart and labelled so it is never pressed by mistake. */
            (st === "not_signed_in" ? '<button type="button" class="mini" data-pr-fresh="' + prEsc(p.venue_id) + '">Start a fresh ' + linkDays() + ' days</button>' : "") +
            '<button type="button" class="mini" data-pr-edit="' + prEsc(p.venue_id) + '">Edit details</button>' +
            /* Jobs row 451: coaster packs sent to this prospect (date + how many), in Coaster leads below (vp-coaster-hq.js). */
            (p.venue_id && st !== "card_added" && st !== "cancelled" ? '<button type="button" class="mini" data-pr-coasters="' + prEsc(p.venue_id) + '">Coasters sent</button>' : "") +
            (!p.called && !done ? '<button type="button" class="mini' + (p.flag ? " win" : "") + '" data-pr-called="' + prEsc(p.venue_id) + '">Called</button>' : "") +
            (p.venue_id ? '<button type="button" class="mini" data-pr-viewas="' + prEsc(p.venue_id) + '">View as</button>' : "") +
            /* Dean, 11 Dec 2026: HQ's own say on Lost. Not on a card-added venue (a customer now). */
            (p.venue_id && st !== "card_added" ? (p.lost ? '<button type="button" class="mini" data-pr-back="' + prEsc(p.venue_id) + '">Back to prospects</button>'
              : '<button type="button" class="mini" data-pr-lost="' + prEsc(p.venue_id) + '">Mark lost</button>') : "");
          return acts ? '<div class="practs">' + acts + "</div>" : "";
        })();
    var last = st === "free_month" && p.last_days;
    var yellow = p.flag === "call_requested" || (p.flag === "no_sign_in" && p.tel);
    var open = !!S.expanded[p.venue_id];
    /* THEIR SIGN-IN PHONE (Jobs 294, Dean 9 Nov 2026): no mobile on the account, but the login they sign in with has
       one. Shown, never used: texts, calls and sign-in links still go only to p.mobile / p.tel. */
    var sub = [p.contact_name, p.mobile || p.phone, !p.mobile && p.login_mobile ? "Sign-in phone: " + String(p.login_mobile).replace(/ /g, "\u00a0") : ""].filter(Boolean).join(" \u00b7 ");
    return '<div class="panel pad prcard' + (yellow ? " flagged" : "") + (p.flag === "call_requested" ? " req" : "") + (last ? " last3" : "") + (open ? " open" : "") +
      '" data-pr-id="' + prEsc(p.venue_id) + '" data-pr-st="' + prEsc(st) + '">' +
      '<div class="prtop"><div class="prname">' + prEsc(p.name || "A venue") + (sub ? '<span class="prsub">' + prEsc(sub) + "</span>" : "") + "</div>" + statusHtml(p) + flagHtml(p) + day21Html(p) + (p.resend_draft ? '<span class="badge roll prdraftbadge">Draft waiting</span>' : "") + "</div>" +
      '<div class="prmore"' + (open ? "" : " hidden") + ">" +
      (why ? '<div class="prwhy">' + prEsc(why) + "</div>" : "") +
      (quietNoPhone ? '<div class="prquiet" data-pr-quiet="1">' + prEsc("Nobody has signed in since they were set up " + ago(p.days_since_setup) +
        ". No phone on file, so a follow-up email is drafted for Dean to approve.") + "</div>" : "") +
      (day21Words(p) ? '<div class="prd21line" data-pr-day21line="1">' + prEsc("Day " + p.day21.day + " of their free month: " + p.day21.words +
        ". Nothing has been sent to them about it.") + "</div>" : "") +
      (last ? '<div class="prlast" data-pr-last="1">' + prEsc(p.days_left === 1 ? "Last day of their free month, and no card yet." :
        p.days_left + " days left in their free month, and no card yet.") + "</div>" : "") +
      chipsHtml(p) + draftHtml(p) +
      '<div class="prgrid">' +
        /* Account manager (INBOX 1016): who the automatic emails and texts sign with; one tap saves it (vp-account-manager-hq.js). */
        (root.VPAccountManager ? root.VPAccountManager.slotHtml(p) : "") +
        '<div><span class="k">Contact</span>' + prEsc(p.contact_name || "No name given") + "</div>" +
        '<div><span class="k">Phone</span>' + phoneHtml(p) + "</div>" +
        '<div><span class="k">Mobile</span>' + mobileHtml(p) + "</div>" +
        '<div><span class="k">Email</span>' + (p.email ? '<a href="mailto:' + prEsc(p.email) + '">' + prEsc(p.email) + "</a>" : "None") + "</div>" +
        '<div><span class="k">Website</span>' + (/^https?:\/\//i.test(String(p.website || "")) ? '<a href="' + prEsc(p.website) + '" target="_blank" rel="noopener">' + prEsc(siteHost(p.website)) + "</a>" : "None") + "</div>" +
        '<div><span class="k">Set up</span>' + prEsc(when(p.created_at)) + " (" + prEsc(ago(p.days_since_setup)) + "), by " + prEsc(sourceText(p)) + "</div>" +
        '<div><span class="k">Welcome email</span>' + prEsc(welcomeText(p.welcome)) + "</div>" +
        /* Where it got to (Dean, 5 Nov 2026: "make sure our emails are making it somewhere"): the Worker's words, from
           Resend, the bounce record and their own sign-in link. A bounce or a cancel is red, a sign-in green. */
        (p.delivery && p.delivery.words ? '<div><span class="k">Delivery</span><span data-pr-delivery="' + prEsc(p.delivery.welcome || "") + '" style="' +
          (/^(bounced|complained|cancelled|failed)$/.test(p.delivery.welcome || "") && !p.delivery.signed_in_at && !p.delivery.link_opened_at ? "color:#b3261e;font-weight:700" :
           p.delivery.signed_in_at ? "color:#1b7a3a;font-weight:700" : "") + '">' + prEsc(p.delivery.words) + "</span></div>" : "") +
        (done ? "" : '<div><span class="k">Last sign-in</span>' + prEsc(signInText(p)) + "</div>") +
        (done ? "" : '<div><span class="k">Last activity</span><span data-pr-activity="1">' + prEsc(activityText(p)) + "</span></div>") +
        (p.lost ? '<div><span class="k">Why it is in Lost</span><span data-pr-lostwhy="1">' + prEsc(LOST_WHY[p.lost_why] || "Marked lost") + "</span></div>" : "") +
        '<div><span class="k">First sign-in</span><span data-pr-first="1">' + prEsc(firstSignInText(p)) + "</span></div>" +
        '<div><span class="k">Free month ends</span><span data-pr-ends="1">' + prEsc(freeMonthText(p)) + "</span></div>" +
        (st === "cancelled" ? '<div><span class="k">Why they cancelled</span><span data-pr-why="1">' + whyHtml(p) + "</span></div>" : "") +
        '<div><span class="k">Price</span><span data-pr-rate="1">' + prEsc(rateText(p)) + "</span></div>" +
        '<div><span class="k">Where</span>' + prEsc([p.postcode, p.state].filter(Boolean).join(" ") || "Not known") + "</div>" +
      "</div>" + called + form + "</div></div>";
  }
  /* LAST ACTIVITY (Dean, 11 Dec 2026): the Worker's last_activity_at and what it was, in plain words. */
  var ACTIVITY = { set_up: "set up", first_sign_in: "first sign-in", sign_in: "signed in", card_choice: "card choice", game: "played a game",
    reply: "replied to us", called: "marked Called", back: "moved back to prospects" };
  function activityText(p) {
    if (!p || !p.last_activity_at) return "Not known";
    var d = Math.floor((Date.now() - Date.parse(p.last_activity_at)) / 86400000);
    return when(p.last_activity_at) + " (" + ago(d) + "), " + (ACTIVITY[p.last_activity] || "activity") + (p.activity_known === false ? ". Replies and games could not be checked just now" : "");
  }
  var LOST_WHY = { never: "Never signed in, set up 30 or more days ago, and no reply", paused: "Paused 14 or more days, with no reply, sign-in or game since",
    cancelled: "They cancelled", marked: "Marked lost in HQ, nothing from them since" };
  function lostHtml(lost) {
    if (!lost.length) return "";
    return '<div class="prlostwrap"><button type="button" class="btn ghost sp prlosthead" data-pr-lost-toggle="1" aria-expanded="' + (S.lostOpen ? "true" : "false") + '">Lost <span class="mono">' + lost.length + "</span></button>" +
      '<div class="note" style="margin:6px 0 10px">Never signed in for 30 days, paused 14 days, or cancelled, with no reply since. A reply, a sign-in or a game brings one back up by itself. Nothing is deleted.</div>' +
      (S.lostOpen ? '<div class="prlist prlost">' + lost.map(cardHtml).join("") + "</div>" : "") + "</div>";
  }
  function quietHtml(quiet, d) {
    if (!quiet.length) return "";
    var days = (d && d.gone_quiet_days) || 14;
    return '<div class="prquietgrp" data-pr-quietgrp="1"><div class="lblk prquiethead" style="margin:0">Quiet for 2 weeks or more <span class="mono">' + quiet.length + "</span></div>" +
      '<div class="note" style="margin:6px 0 10px">No reply, sign-in or game from them, and no email, text or call from us, in ' + prEsc(days) +
      " days or more. Anything from them or from us moves one back up. Mark lost if they are not coming back.</div>" +
      '<div class="prlist">' + quiet.map(cardHtml).join("") + "</div></div>";
  }
  function headHtml(d) {
    var n = (d.prospects || []).filter(function (p) { return !p.lost; }).length, f = d.follow_up_count || 0;
    return '<div class="rowbetween"><div class="lblk" style="margin:0">Prospects <span class="mono">' + n + "</span>" +
      (f ? ' <span class="prsum">' + f + " to call</span>" : "") + "</div>" +
      '<button class="btn ghost sp" type="button" id="prRefresh">Refresh</button></div>' +
      '<div class="note" style="margin:0 0 14px">Venues we set up that have not signed up yet. When one adds their card it moves to Venues by itself. ' +
      "Anyone who asked for a call is flagged Call requested, and anyone who has not signed in " + prEsc(d.follow_up_days) +
      " days after setup is flagged Call them when we have their phone number. With no number, a follow-up email is drafted for Dean to approve instead. Mark Called once you have rung them. The free month starts at their first sign-in;" +
      " its last " + prEsc(d.last_days || 3) + " days are highlighted." +
      " From day " + prEsc(d.day21_day || 21) + " of a free month, a venue that has not played the games it picked at setup (or any game, if it did not say) is flagged in red; nothing is sent to them." +
      (d.free_month_ready === false ? " Free months are not recorded until migration 127 is run." : "") +
      (d.signed_up ? " " + prEsc(d.signed_up) + " earlier prospect" + (d.signed_up === 1 ? " has" : "s have") + " signed up." : "") + "</div>";
  }
  /* SIGN-UPS TO CHECK (Dean, 5 and 6 Nov 2026, INBOX 81): from the offer page's no-card start. An account made for a
     venue NOT on our licensed list (a name and a postcode are enough for now) waits here until HQ taps Checked; a start
     held because the mobile or email is already on venueplay (one free month per mobile and per email) waits for
     Approve or Refuse. The text code to their mobile has passed. Approve makes the
     normal prospect account (10 players, no card) and sends the normal welcome; Refuse makes nothing. One tap each,
     owner or accounts only (POST /admin/signup-starts, /admin/signup-start/decide). Each also has a help desk ticket. */
  function heldHtml(h) {
    if (S.heldFailed) return '<div class="panel pad prheld" id="prHeld"><div class="lblk" style="margin:0 0 6px">Sign-ups to check</div><div class="note" style="margin:0">Could not read the sign-ups to check just now. This is not the same as none. Refresh to try again.</div></div>';
    if (!h || !h.length) return "";
    return '<div class="panel pad prheld" id="prHeld"><div class="lblk" style="margin:0 0 6px">Sign-ups to check <span class="mono">' + h.length + "</span></div>" +
      '<div class="note" style="margin:0 0 10px">From "Have a play for free" on the offer page. Their mobile is proven by the text code. A venue not on our licensed list already has its account: look it over and tap Checked. A held one (its mobile or email is already on venueplay) has nothing made yet: Approve makes the normal account and sends the welcome.</div>' +
      h.map(function (r) {
        return '<div class="prheldrow"><div class="prname">' + prEsc(r.venue_name) + ' <span class="mono">' + prEsc(r.postcode) + (r.au_state ? " " + prEsc(r.au_state) : "") + "</span>" +
          '<span class="prsub">' + prEsc(r.contact_name) + ", " + prEsc(r.email) + ", " + prEsc(r.mobile) + " &middot; " + prEsc(when(r.created_at, true)) +
          (r.ticket_no ? " &middot; ticket #" + prEsc(r.ticket_no) : "") + "</span>" +
          '<span class="prwhy">' + prEsc(r.why) + "</span></div>" +
          (r.made
            ? '<div class="practs" style="margin-top:6px"><button class="btn ghost sp" type="button" data-st-checked="' + prEsc(r.id) + '">Checked</button></div></div>'
            : '<div class="practs" style="margin-top:6px"><button class="btn sp" type="button" data-st-approve="' + prEsc(r.id) + '">Approve</button>' +
              '<button class="btn ghost sp" type="button" data-st-refuse="' + prEsc(r.id) + '">Refuse</button></div></div>');
      }).join("") + "</div>";
  }
  /* Everyone the tab can show: the prospects (the Worker's order, who to ring first), then Card added. */
  function allOf(d) { return (d.prospects || []).concat(d.card_added || []); }
  function matches(p, f) {
    if (f === "all") return true;
    if (f === "last_days") return statusOf(p) === "free_month" && !!p.last_days;
    if (f === "not_played") return !!(p.day21 && p.day21.words);
    return statusOf(p) === f;
  }
  function filterLabel(f) { return f === "all" ? "All statuses" : f === "last_days" ? "Last " + ((S.data && S.data.last_days) || 3) + " days of free month" :
    f === "not_played" ? "Games not played by day " + ((S.data && S.data.day21_day) || 21) : STATUS[f].label; }
  function sorted(list, how) {
    var out = list.map(function (p, i) { return { p: p, i: i }; });
    var setup = function (x) { return Date.parse(x.p.created_at) || 0; };
    var cmp = {
      call: function (a, b) { return a.i - b.i; },
      status: function (a, b) { return (STATUS[statusOf(a.p)].rank - STATUS[statusOf(b.p)].rank) || (dl(a.p) - dl(b.p)) || a.i - b.i; },
      days_left: function (a, b) { return (dl(a.p) - dl(b.p)) || (STATUS[statusOf(a.p)].rank - STATUS[statusOf(b.p)].rank) || a.i - b.i; },
      newest: function (a, b) { return (setup(b) - setup(a)) || a.i - b.i; },
      activity: function (a, b) { return ((Date.parse(b.p.last_activity_at) || 0) - (Date.parse(a.p.last_activity_at) || 0)) || a.i - b.i; }
    }[how] || function (a, b) { return a.i - b.i; };
    return out.sort(cmp).map(function (x) { return x.p; });
  }
  /* Fewest days left first; a prospect with no free month running sorts after every one that has. */
  function dl(p) { return statusOf(p) === "free_month" && p.days_left != null ? p.days_left : 9999; }
  function barHtml(all) {
    var opts = FILTERS.map(function (f) {
      var n = all.filter(function (p) { return matches(p, f); }).length;
      return '<option value="' + f + '"' + (S.filter === f ? " selected" : "") + ">" + prEsc(filterLabel(f)) + " (" + n + ")</option>";
    }).join("");
    var sorts = [["call", "Who to call first"], ["status", "Status"], ["days_left", "Fewest days left"], ["newest", "Newest set up"], ["activity", "Latest activity"]].map(function (o) {
      return '<option value="' + o[0] + '"' + (S.sort === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
    }).join("");
    return '<div class="filterbar prbar"><label class="prlbl" for="prFilter">Show</label><select id="prFilter">' + opts + "</select>" +
      '<label class="prlbl" for="prSort">Sort by</label><select id="prSort">' + sorts + "</select></div>";
  }
  function listHtml(d) {
    if (d.error) return '<div class="panel pad"><div class="empty" style="border:none;background:none">' + prEsc(d.error) + "</div></div>";
    return heldHtml(S.held) + listOnly(d);
  }
  function listOnly(d) {
    var every = allOf(d);
    if (!every.length) return headHtml(d) + '<div class="panel pad"><div class="empty" style="border:none;background:none">No prospects waiting. Set one up from Venues.</div></div>';
    /* Lost (Dean, 11 Dec 2026): out of the list and the filters, in its own collapsed group at the very bottom. */
    var all = every.filter(function (p) { return !p.lost; }), lost = sorted(every.filter(function (p) { return !!p.lost; }), "activity");
    if (FILTERS.indexOf(S.filter) === -1) S.filter = "all";
    var list = sorted(all.filter(function (p) { return matches(p, S.filter); }), S.sort);
    /* Gone quiet (Dean, 15 Dec 2026): the Worker's gone_quiet rows sit under their own divider below the active ones,
       whatever the sort; each group keeps the chosen order. Not collapsed. */
    var active = list.filter(function (p) { return !p.gone_quiet; }), quiet = list.filter(function (p) { return !!p.gone_quiet; });
    return headHtml(d) + barHtml(all) + (list.length
      ? (active.length ? '<div class="prlist">' + active.map(cardHtml).join("") + "</div>" : "") + quietHtml(quiet, d)
      : '<div class="panel pad"><div class="empty" style="border:none;background:none">No prospects are ' + prEsc(filterLabel(S.filter)) + ' right now.</div></div>') + lostHtml(lost);
  }

  /* ---- the Worker ---- */
  function token() {
    try { return root.VP.getClient().auth.getSession().then(function (r) { return (r && r.data && r.data.session && r.data.session.access_token) || ""; }); }
    catch (e) { return Promise.resolve(""); }
  }
  function post(path, body) {
    return token().then(function (t) {
      var h = { "Content-Type": "application/json" }; if (t) h.Authorization = "Bearer " + t;
      return root.fetch(API + path, { method: "POST", headers: h, body: JSON.stringify(body || {}) });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        j._status = r.status;
        if (r.status === 404 && !j.error) j.error = "Prospects is not on the Worker yet (deploy venueplay-api-FULL.js, after migration 125).";
        if (!r.ok && !j.error) j.error = "That did not go through (" + r.status + "). Try again.";
        return j;
      });
    }).catch(function () { return { error: "Could not reach the server. Try again in a minute." }; });
  }

  /* ---- the tab, the pane, the count ---- */
  function setCount(n) {
    var b = $("prTab"); if (!b) return;
    var sp = b.querySelector(".tabcount");
    if (!sp) { sp = doc.createElement("span"); sp.className = "hdbadge tabcount"; b.appendChild(sp); }
    /* L9 (audit 18 Dec): a count that could not be read is "?", never a 0 that rolls up into Sales as nothing to do. */
    if (n === null) { sp.textContent = "?"; sp.hidden = false; sp.setAttribute("aria-label", "an unknown number to call: the list could not be read"); return; }
    sp.textContent = n > 99 ? "99+" : String(n || 0);
    sp.hidden = !n;
    sp.setAttribute("aria-label", (n || 0) + " to call");
  }
  /* HQ menu step 1 (18 Nov 2026): hq.html now has its own #paneProspects (Set up a prospect at the top, Venues who want
     to hear from us at the bottom) with a #prSlot for this list. With no slot this makes the pane itself, as before. */
  function addPane() {
    if ($("prBody")) return;
    var slot = $("prSlot"), p = slot;
    if (!slot) {
      if ($("paneProspects")) return;
      var host = $("paneVenues") ? $("paneVenues").parentNode : doc.body;
      p = doc.createElement("div"); p.id = "paneProspects"; p.className = "hidden";
    }
    p.innerHTML = "<style>" +
      ".prlist{display:grid;gap:12px}" +
      ".prcard{border-left:3px solid transparent}.prcard.flagged{border-left-color:var(--roll)}" +
      ".prlist{gap:8px}.prcard.panel.pad{padding:10px 14px}.prcard.open{padding:14px}" +
      ".prtop{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.prname{font-weight:800;font-size:15px;color:#fff;flex:1;min-width:0;overflow-wrap:anywhere}" +
      ".prsub{display:block;font-weight:500;font-size:12.5px;color:var(--muted);margin-top:1px}" +
      "button.badge.prst{cursor:pointer;font:inherit;font-size:12px;font-weight:700;line-height:1.2;padding:5px 10px;border-radius:999px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}" +
      "button.badge.prst:focus-visible{outline:2px solid var(--pink);outline-offset:2px}" +
      "button.badge.prst::after{content:\"\\25BE\";font-size:10px;opacity:.8}button.badge.prst[aria-expanded=true]::after{content:\"\\25B4\"}" +
      ".prmore{margin-top:10px;border-top:1px solid var(--line-2,rgba(255,255,255,.08));padding-top:10px}" +
      ".prsend{display:inline-flex;flex-direction:column;align-items:flex-start;line-height:1.2}.prvia{font-size:11px;font-weight:500;color:var(--muted);margin-top:2px}" +
      ".prcall{text-decoration:none;font-weight:800;color:var(--pink)!important}" +
      ".predit{margin-top:12px;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px 16px}.predit .practs,.predit .prerr{grid-column:1/-1}" +
      ".predit input{width:100%}.predit .note{margin-top:3px;font-size:12px}.prerr{color:#FF8A8E;font-weight:700;font-size:13px}" +
      ".prwhy{color:var(--roll);font-size:13px;margin-top:4px}" +
      ".prgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px 18px;margin-top:12px;font-size:13.5px}" +
      ".prgrid > div{min-width:0;overflow-wrap:anywhere}.prgrid .k{display:block;font-size:11px;text-transform:none;color:var(--faint);margin-bottom:2px}" +
      ".prgrid a{color:var(--text)}.prtel{font-weight:800;color:var(--pink)!important;text-decoration:none;font-size:15px}.prnum{white-space:nowrap}" +
      ".prnophone{color:var(--muted)}.prquiet{color:var(--muted);font-size:13px;margin-top:4px}.prcalled{margin-top:12px;font-size:13px;color:var(--win)}.prnote{color:var(--text)}" +
      ".practs{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center}.prform{margin-top:12px}.prform textarea{width:100%;margin-top:4px}" +
      ".prsum{color:var(--roll);letter-spacing:0;text-transform:none;font-weight:700;margin-left:6px}" +
      ".badge.roll{background:rgba(245,165,36,.14);color:var(--roll);border:1px solid rgba(245,165,36,.4)}" +
      ".badge.prreq{background:rgba(229,72,77,.16);color:#FF8A8E;border:1px solid rgba(229,72,77,.55)}.prcard.req{border-left-color:#E5484D}" +
      ".prbar{margin:0 0 14px}.prbar select{min-width:0;flex:1 1 180px;max-width:280px}.prlbl{font-size:11px;text-transform:none;color:var(--faint)}" +
      ".badge.prst-none{background:rgba(255,255,255,.06);color:var(--muted);border:1px solid rgba(255,255,255,.14)}" +
      ".badge.prst-free{background:rgba(53,208,127,.12);color:var(--win);border:1px solid rgba(53,208,127,.4)}" +
      ".badge.prst-free.prst-last{background:rgba(245,165,36,.18);color:var(--roll);border-color:rgba(245,165,36,.65)}" +
      ".badge.prst-card{background:rgba(255,31,142,.12);color:var(--pink);border:1px solid rgba(255,31,142,.45)}" +
      ".badge.prst-paused{background:rgba(229,72,77,.12);color:#FF8A8E;border:1px solid rgba(229,72,77,.4)}" +
      ".badge.prst-cancel{background:rgba(154,154,164,.10);color:var(--faint);border:1px solid rgba(154,154,164,.3);text-decoration:line-through}" +
      ".prcard.last3{border-left-color:var(--roll);box-shadow:inset 0 0 0 1px rgba(245,165,36,.35)}" +
      ".prheld{margin:0 0 14px;border-left:3px solid var(--pink)}.prheldrow{padding:10px 0;border-top:1px solid var(--line-2,rgba(255,255,255,.08))}" +
      ".prheldrow .prname{display:block}" +
      ".badge.prd21{background:rgba(229,72,77,.12);color:#FF8A8E;border:1px solid rgba(229,72,77,.45);text-transform:none;letter-spacing:0;white-space:normal;text-align:left}" +
      ".prd21line{margin-top:8px;padding:5px 10px;border-radius:8px;background:rgba(229,72,77,.10);color:#FF8A8E;font-weight:700;font-size:13px}" +
      ".prmails{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0}.prmail{font-size:13px;line-height:1.4;padding:5px 10px;border-radius:8px;background:rgba(255,255,255,.06);color:var(--text)}.prmail.bad{background:rgba(229,72,77,.12);color:#FF8A8E}.prmail.good{background:rgba(46,160,67,.14);color:var(--win)}.prmail.open{background:rgba(245,165,36,.14);color:var(--roll)}" +
      ".prdraft{margin:12px 0 0;padding:12px;border:1px dashed var(--roll);border-radius:10px}.prdrafthead{font-weight:800;font-size:12px;color:var(--roll);letter-spacing:.04em}.prdraftwhy{font-size:13px;color:var(--muted);margin:6px 0}.prdrafttext{font-size:14px;line-height:1.5;margin:6px 0 8px;width:100%;box-sizing:border-box;background:transparent;color:var(--text);border:0}textarea.prdrafttext{border:1px solid var(--line,#444);border-radius:8px;padding:8px;font-family:inherit}.prdraftbadge{margin-left:6px}" +
      ".prquietgrp{margin-top:22px;padding-top:14px;border-top:1px solid var(--line-2,rgba(255,255,255,.08))}.prquietgrp .prcard{opacity:.9}" +
      ".prlostwrap{margin-top:22px;padding-top:14px;border-top:1px solid var(--line-2,rgba(255,255,255,.08))}.prlost .prcard{opacity:.85}" +
      ".prlast{display:inline-block;margin-top:8px;padding:5px 10px;border-radius:8px;background:rgba(245,165,36,.14);color:var(--roll);font-weight:700;font-size:13px}" +
      "@media (max-width:560px){.prbar select{max-width:none;flex-basis:100%}.prlbl{flex-basis:100%;margin-top:4px}.prname{flex-basis:100%}.practs > *{flex:1 1 auto}}" +
      "</style><div id=\"prBody\"><div class=\"note\">Loading prospects...</div></div>";
    if (!slot) host.insertBefore(p, $("paneLive") || null);
    p.addEventListener("click", onClick);
  }
  function draw() {
    var body = $("prBody"); if (!body || !S.data) return;
    var keep = $("prNote") ? $("prNote").value : "";
    body.innerHTML = listHtml(S.data);
    if ($("prNote")) { $("prNote").value = keep; }
    var r = $("prRefresh"); if (r) r.addEventListener("click", function () { load(); });
    var f = $("prFilter"); if (f) f.addEventListener("change", function () { S.filter = this.value; draw(); });
    var o = $("prSort"); if (o) o.addEventListener("change", function () { S.sort = this.value; draw(); });
  }
  function load() {
    if (S.loading) return S.loading;
    S.loading = Promise.all([post("/admin/prospects", {}), post("/admin/signup-starts", {})]).then(function (both) {
      var d = both[0], h = both[1] || {};
      S.held = (h && h.ok && Array.isArray(h.held)) ? h.held : [];   // before migration 170: none, and nothing said
      S.heldFailed = !!(h && h.error && !h.need_migration && h._status !== 401 && h._status !== 403);   // a real failed read is said (audit 18 Dec, M6)
      S.loading = false;
      var tab = $("prTab");
      if (d._status === 401 || d._status === 403) { if (tab) tab.hidden = true; return d; }   // not for this HQ role
      if (tab) tab.hidden = false;
      S.data = d;
      S.ids = {};
      (d.prospects || []).forEach(function (p) { S.ids[p.venue_id] = true; });
      S.byId = {};
      allOf(d).forEach(function (p) { S.byId[p.venue_id] = p; });
      setCount(d.error || S.heldFailed ? null : (d.follow_up_count || 0) + S.held.length);
      draw();
      try { doc.dispatchEvent(new root.CustomEvent("vp-prospects")); } catch (e) {}
      return d;
    });
    return S.loading;
  }
  function editSave(t) {
    var id = t.getAttribute("data-pr-edit-save"), p = S.byId[id] || {};
    var v = function (k) { return (($(k) || {}).value || "").trim(); };
    var body = { venue_id: id }, want = { contact_name: v("prEdName"), email: v("prEdEmail"), mobile: v("prEdMobile"), phone: v("prEdPhone") };
    var lock = signinLocked(p);
    Object.keys(want).forEach(function (k) { if (lock && (k === "email" || k === "mobile")) return; if (want[k] !== String(p[k] || "")) body[k] = want[k]; });
    var err = $("prEdErr");
    var say = function (m) { if (err) { err.textContent = m; err.hidden = !m; } };
    if (Object.keys(body).length === 1) { S.editing = null; draw(); return; }
    t.disabled = true; t.textContent = "Saving...";
    post("/admin/prospect/update", body).then(function (j) {
      if (j.error) { t.disabled = false; t.textContent = "Save details"; say(j.error); return; }
      S.editing = null; S.loading = false;
      load().then(function () { if (j.warnings && j.warnings.length && root.vpTell) root.vpTell("Saved.\n\n" + j.warnings.join("\n")); });
    });
  }
  function decide(t) {
    var yes = t.hasAttribute("data-st-approve"), chk = t.hasAttribute("data-st-checked");
    var sid = t.getAttribute(yes ? "data-st-approve" : chk ? "data-st-checked" : "data-st-refuse");
    var label = yes ? "Approve" : chk ? "Checked" : "Refuse";
    t.disabled = true; t.textContent = yes ? "Approving..." : chk ? "Saving..." : "Refusing...";
    post("/admin/signup-start/decide", { start_id: sid, decision: yes ? "approve" : chk ? "checked" : "refuse" }).then(function (j) {
      if (j.error) { t.disabled = false; t.textContent = label; if (root.vpTell) root.vpTell(j.error); else t.title = j.error; return; }
      S.loading = false;
      load().then(function () {
        if (yes && root.vpTell) root.vpTell("Approved. The account is made" + (j.welcome_sent ? " and the welcome is on its way." : ".") +
          (j.warnings && j.warnings.length ? "\n\n" + j.warnings.join("\n") : ""));
      });
    });
  }
  /* Mark lost / Back to prospects (POST /admin/prospect/lost): one audit row, newest wins; then the list reloads. */
  function lostAct(t) {
    var back = t.hasAttribute("data-pr-back"), id = t.getAttribute(back ? "data-pr-back" : "data-pr-lost"), label = back ? "Back to prospects" : "Mark lost";
    t.disabled = true; t.textContent = "Saving...";
    return post("/admin/prospect/lost", back ? { venue_id: id, undo: true } : { venue_id: id }).then(function (j) {
      if (j.error) { t.disabled = false; t.textContent = label; if (root.vpTell) root.vpTell(j.error); else t.title = j.error; return j; }
      S.loading = false; return load();
    });
  }
  function onClick(e) {
    var t = e.target.closest && e.target.closest("button"); if (!t) return;
    if (t.hasAttribute("data-pr-lost-toggle")) { S.lostOpen = !S.lostOpen; draw(); return; }
    if (t.hasAttribute("data-pr-lost") || t.hasAttribute("data-pr-back")) { lostAct(t); return; }
    if (t.hasAttribute("data-pr-toggle")) { var tid = t.getAttribute("data-pr-toggle"); if (S.expanded[tid]) delete S.expanded[tid]; else S.expanded[tid] = true; draw(); return; }
    if (t.hasAttribute("data-pr-draft-yes") || t.hasAttribute("data-pr-draft-no")) { draftAct(t); return; }
    if (t.hasAttribute("data-pr-draft-edit")) { S.draftEdit = t.getAttribute("data-pr-draft-edit"); draw(); if ($("prDraftText")) $("prDraftText").focus(); return; }
    if (t.hasAttribute("data-pr-edit")) { S.editing = t.getAttribute("data-pr-edit"); S.open = null; draw(); if ($("prEdName")) $("prEdName").focus(); return; }
    if (t.hasAttribute("data-pr-edit-close")) { S.editing = null; draw(); return; }
    if (t.hasAttribute("data-pr-edit-save")) { editSave(t); return; }
    if (t.hasAttribute("data-st-approve") || t.hasAttribute("data-st-refuse") || t.hasAttribute("data-st-checked")) { decide(t); return; }
    if (t.hasAttribute("data-pr-called")) { S.open = t.getAttribute("data-pr-called"); S.editing = null; draw(); if ($("prNote")) $("prNote").focus(); return; }
    if (t.hasAttribute("data-pr-close")) { S.open = null; draw(); return; }
    // View as: hq.html's own viewAs (window.hqViewAs), the one the Venues row calls. Never a second copy here.
    if (t.hasAttribute("data-pr-viewas")) { if (typeof root.hqViewAs === "function") root.hqViewAs(t.getAttribute("data-pr-viewas"), t); return; }
    // The same function as the Venues row's button (hq.html hqSigninLink), so both say the same thing; the row tells it
    // their email, mobile and booked welcome, so it can say how the link will go before it goes.
    if (t.hasAttribute("data-pr-signin")) { var sid = t.getAttribute("data-pr-signin"); if (typeof root.hqSigninLink === "function") root.hqSigninLink(sid, t, S.byId[sid]); return; }
    if (t.hasAttribute("data-pr-coasters")) { var cid = t.getAttribute("data-pr-coasters"); if (root.VPCoaster && root.VPCoaster.packFor) root.VPCoaster.packFor("v:" + cid, (S.byId[cid] || {}).name || ""); return; }
    if (t.hasAttribute("data-pr-fresh")) { var fid = t.getAttribute("data-pr-fresh"); if (typeof root.hqFreshWindow === "function") root.hqFreshWindow(fid, t, S.byId[fid]); return; }
    var id = t.getAttribute("data-pr-save") || t.getAttribute("data-pr-undo");
    if (!id) return;
    var undo = t.hasAttribute("data-pr-undo");
    var note = undo ? "" : (($("prNote") || {}).value || "").trim();
    t.disabled = true; t.textContent = undo ? "Undoing..." : "Saving...";
    post("/admin/prospect/called", undo ? { venue_id: id, undo: true } : { venue_id: id, note: note }).then(function (j) {
      if (j.error) { t.disabled = false; t.textContent = undo ? "Undo" : "Save as called"; if (root.vpTell) root.vpTell(j.error); else t.title = j.error; return; }
      S.open = null; S.loading = false; load();
    });
  }
  function start() {
    if (!$("hqNav")) return;
    addPane();
    $("hqNav").addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("button");
      if (b && b.getAttribute("data-pane") === "prospects") load();
    });
    // Once HQ has signed in: the count belongs on the tab before anybody opens it.
    var tries = 0;
    (function wait() {
      try { if (root.VP && root.VP.getClient) { token().then(function (t) { if (t) load(); else if (tries++ < 40) root.setTimeout(wait, 500); }); return; } } catch (e) {}
      if (tries++ < 40) root.setTimeout(wait, 500);
    })();
  }

  root.VPProspects = { load: load, isProspect: function (id) { return !!S.ids[id]; }, get: function (id) { return S.byId[id] || null; }, linkDays: linkDays,
    _t: { lostAct: lostAct, activityText: activityText, cardHtml: cardHtml, listHtml: listHtml, heldHtml: heldHtml, when: when, S: S, statusLabel: statusLabel, onClick: onClick, editHtml: editHtml } };
  if (doc && doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start); else if (doc) start();
})(typeof window !== "undefined" ? window : this);
