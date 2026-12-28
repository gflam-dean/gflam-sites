/* ============================================================================
   HQ > SALES > WEBSITE SIGN-UPS (31 Oct 2026; migration 134; the tab was "Subscribers" until the HQ menu, 18 Nov 2026,
   so it is not mixed up with a venue's own subscribers in its monthly report). Loaded by app/hq.html with one line.

   Who asked for the monthly VenuePlay email from the sales pages (home, the offer page, See a
   night), how many a week and from which page, and any venue or prospect each one looks like.
   This tab IS the quiet notice: a sign-up sends Dean nothing, it simply appears here.

   NOT A COLD LEAD. A subscriber opted in to one email a month. A match to a venue or a prospect is
   shown so HQ knows who they are; it is never a reason to ring, email, follow or add them to an
   Instantly campaign, and nothing on this tab does any of those.

   The billing Worker decides everything (POST /admin/subscribers, owner or accounts only): each
   row's state (on the list; re-subscribed, back after an unsubscribe, with both dates; unsubscribed; held by hand),
   its match, and the counts. Export CSV is POST /admin/subscribers/export, audited.

   It owns its pane (#paneSubscribers) and its tab's count (sign-ups in the last 7 days); hq.html's
   own pane switcher shows and hides the pane like any other ("subscribers" is in its PANES). When
   HQ gets its sub menus this tab moves under Sales by moving its one button.
   THE MONTHLY EMAIL (Jobs row 677, 15 Dec 2026; migration 276): a card at the top of this tab. Dean writes this
   month's subject and words (nothing here writes them for him), saves, previews the exact email, sees how many it
   goes to, sends a test to his own login's email, and an owner presses Send. Send asks first, then sends in batches
   until none are left; a page closed part way shows "Carry on sending". The billing Worker decides everything
   (POST /admin/monthly-email): who is on the list, the switch (MONTHLY_EMAIL), the once-a-month rule.
   House rules: no em dashes; HQ only.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  var API = root.VP_SUBSCRIBERS_API || "https://api.venueplay.com.au";
  var S = { data: null, loading: false, filter: "all", me: null, meMsg: "", mePreview: "", meBusy: false, meMaybe: null };
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var SOURCE = { home: "Home page", offer: "Offer page", "see-a-night": "See a night", site: "Other" };
  var STATE = { active: "On the list", resubscribed: "Re-subscribed", held: "Held", unsubscribed: "Unsubscribed" };

  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function $(id) { return doc.getElementById(id); }
  /* "Sat 31 Oct, 4:35pm", Brisbane (UTC+10 all year). */
  function when(iso, withTime) {
    var t = Date.parse(iso || ""); if (!isFinite(t) || t >= 8.64e15 - 864e5) return "";   // an opt-out with no date is the end of time, never shown as one
    var d = new Date(t + 10 * 3600000), h = d.getUTCHours(), m = d.getUTCMinutes();
    var day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()] + " " + d.getUTCDate() + " " + MON[d.getUTCMonth()];
    return withTime ? day + ", " + ((h % 12) || 12) + ":" + ("0" + m).slice(-2) + (h < 12 ? "am" : "pm") : day;
  }
  function weekLabel(w) { var t = Date.parse(w + "T00:00:00Z"); if (!isFinite(t)) return w; var d = new Date(t); return d.getUTCDate() + " " + MON[d.getUTCMonth()]; }
  function sourceText(s) { return SOURCE[s] || s || "Other"; }

  function matchHtml(m) {
    if (!m) return '<span class="note" style="margin:0">No match</span>';
    var how = m.by === "email" ? "same email" : m.by === "domain" ? "same email domain" : "same venue name";
    return '<span class="badge ' + (m.kind === "prospect" ? "vpsb-pro" : "vpsb-ven") + '">' + (m.kind === "prospect" ? "Prospect" : "Venue") + "</span> "
      + "<b>" + esc(m.name) + "</b>" + (m.status && m.status !== "active" ? ' <span class="note" style="margin:0">(' + esc(m.status) + ")</span>" : "")
      + ' <span class="note" style="margin:0">by ' + how + "</span>";
  }
  function stateHtml(r) {
    return '<span class="badge vpsb-' + esc(r.state) + '" data-vps-state="' + esc(r.state) + '">' + esc(STATE[r.state] || r.state) + "</span>"
      + (r.state === "resubscribed" ? '<div class="note" data-vps-dates style="margin:4px 0 0">Unsubscribed ' + esc(when(r.unsubscribed_at, true) || "(date not recorded)") + ', signed up again ' + esc(when(r.resubscribed_at, true)) + '. Back on for the monthly email only.</div>' : "")
      + (r.state === "unsubscribed" && r.unsubscribed_at ? '<div class="note" data-vps-dates style="margin:4px 0 0">Unsubscribed ' + esc(when(r.unsubscribed_at, true) || "(date not recorded)") + (r.resubscribed_at ? ', after signing up again ' + esc(when(r.resubscribed_at, true)) : "") + '.</div>' : "")
      + (r.state === "held" ? '<div class="note" style="margin:4px 0 0">Held by hand: kept, and sent nothing.' + (r.held_reason ? " (" + esc(r.held_reason) + ")" : "") + '</div>' : "");
  }
  function utmText(u) {
    if (!u) return "";
    return [u.utm_source, u.utm_medium, u.utm_campaign].filter(Boolean).join(" / ");
  }
  function rowHtml(r) {
    return '<tr data-vps-row="' + esc(r.email) + '">'
      + '<td><b>' + esc(r.email) + "</b>" + (r.venue_name ? '<div class="note" style="margin:2px 0 0">' + esc(r.venue_name) + "</div>" : "") + "</td>"
      + "<td>" + esc(when(r.created_at, true)) + "</td>"
      + "<td>" + esc(sourceText(r.source)) + (utmText(r.utm) ? '<div class="note" style="margin:2px 0 0">' + esc(utmText(r.utm)) + "</div>" : "") + "</td>"
      /* The venue's own postcode and the state it is in (2 Nov 2026, migration 141): what an offer by state
         is sent on. A sign-up from before then has none, so the network's state shows, marked as a guess. */
      + '<td data-vps-where>' + (r.postcode ? "<b>" + esc(r.postcode) + "</b> " + esc(r.au_state || "")
          : '<span class="note" style="margin:0">No postcode' + ((r.region || r.country) ? " (network says " + esc(r.region || r.country) + ")" : "") + "</span>") + "</td>"
      + "<td>" + stateHtml(r) + "</td>"
      + '<td data-vps-match>' + matchHtml(r.match) + "</td></tr>";
  }
  function weeksHtml(d) {
    var srcs = (d.sources || ["home", "offer", "see-a-night", "site"]);
    var weeks = (d.by_week || []).slice(0, 8);
    return '<div class="panel"><div class="tscroll"><table class="vpsweeks"><thead><tr><th>Week of</th><th>Sign-ups</th>'
      + srcs.map(function (s) { return "<th>" + esc(sourceText(s)) + "</th>"; }).join("") + "</tr></thead><tbody>"
      + weeks.map(function (w) {
        return '<tr data-vps-week="' + esc(w.week) + '"><td>' + esc(weekLabel(w.week)) + "</td><td><b>" + (w.n || 0) + "</b></td>"
          + srcs.map(function (s) { return "<td>" + ((w.by_source && w.by_source[s]) || 0) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table></div></div>";
  }
  function listHtml(d) {
    if (d.error) return '<div class="panel pad"><div class="empty" style="border:none;background:none" id="vpsErr">' + esc(d.error) + "</div></div>";
    var c = d.counts || {};
    var rows = (d.subscribers || []).filter(function (r) {
      return S.filter === "all" ? true : S.filter === "matched" ? !!r.match : S.filter === "active" ? (r.state === "active" || r.state === "resubscribed") : r.state === S.filter;
    });
    return '<div class="rowbetween" style="margin-bottom:12px"><div class="lblk" style="margin:0">Website sign-ups to the monthly email</div>'
      + '<span class="sp"></span><button class="btn ghost" id="vpsExport">Export CSV</button> <button class="btn ghost" id="vpsRefresh">Refresh</button></div>'
      + '<div class="note" style="margin:0 0 12px">People who asked for the one venueplay email a month from the website. They get the monthly email above, nothing else. '
      + "<b>Not cold leads:</b> never add them to Instantly, and a match is for knowing who they are, not a reason to contact them."
      + (d.emails_on ? "" : " The welcome email is <b>off</b> (SUBSCRIBE_EMAILS), so new sign-ups are kept and sent nothing yet.") + "</div>"
      + '<div class="stats" style="margin-bottom:14px">'
      + '<div class="scard"><div class="k">On the list</div><div class="v g" id="vpsActive">' + (c.active || 0) + '</div><div class="d">get the monthly email</div></div>'
      + '<div class="scard"><div class="k">Re-subscribed</div><div class="v" id="vpsResub">' + (c.resubscribed || 0) + '</div><div class="d">back after unsubscribing</div></div>'
      + '<div class="scard"><div class="k">Unsubscribed</div><div class="v" id="vpsUnsub">' + (c.unsubscribed || 0) + '</div><div class="d">since signing up</div></div>'
      + '<div class="scard"><div class="k">Matched</div><div class="v" id="vpsMatched">' + (c.matched || 0) + '</div><div class="d">look like a venue or prospect</div></div>'
      + "</div>"
      + weeksHtml(d)
      + '<div class="filterbar" style="margin:14px 0 10px"><select id="vpsFilter">'
      + [["all", "Everyone"], ["active", "On the list"], ["resubscribed", "Re-subscribed"], ["unsubscribed", "Unsubscribed"], ["held", "Held"], ["matched", "Matched to a venue or prospect"]]
        .map(function (o) { return '<option value="' + o[0] + '"' + (S.filter === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("")
      + '</select><span class="note" id="vpsMsg" style="margin:0"></span></div>'
      + (rows.length
        ? '<div class="panel"><div class="tscroll"><table class="vpstable"><thead><tr><th>Email and venue</th><th>Signed up</th><th>From</th><th>Postcode</th><th>Status</th><th>Looks like</th></tr></thead><tbody id="vpsRows">'
          + rows.map(rowHtml).join("") + "</tbody></table></div></div>"
        : '<div class="panel pad"><div class="empty" style="border:none;background:none">Nobody here yet.</div></div>');
  }

  /* ---- the monthly email card ---- */
  function meCountText(d) {
    if (d.recipients == null) return '<span id="vpmeCount" data-vpme-count="">' + esc(d.recipients_error || "No count just now.") + "</span>";
    var h = d.held || {}, off = (h.bounced || 0) + (h.blocked || 0) + (h.no_contact || 0) + (h.no_consent || 0);
    return '<span id="vpmeCount" data-vpme-count="' + d.recipients + '">Goes to <b>' + d.recipients + "</b> " + (d.recipients === 1 ? "person" : "people")
      + (d.left != null && d.left !== d.recipients ? " (" + d.left + " not sent yet)" : "") + ".</span>"
      + (off ? ' <span class="note" style="margin:0">' + off + " kept off: bounced, blocked or do not contact.</span>" : "");
  }
  function meHtml(d) {
    if (!d) return "";
    if (d.error) return '<div class="panel pad" style="margin-bottom:14px"><div class="lblk" style="margin:0 0 6px">Monthly email</div><div class="note" id="vpmeErr" style="margin:0">' + esc(d.error) + "</div></div>";
    var dr = d.draft || {}, st = dr.status || "draft", locked = st === "sending" || st === "sent";
    var head = '<div class="rowbetween" style="margin-bottom:8px"><div class="lblk" style="margin:0">Monthly email, ' + esc(d.month_name || d.month || "") + "</div>"
      + '<span class="sp"></span><span class="badge" id="vpmeState" data-vpme-state="' + esc(st) + '">'
      + esc(st === "sent" ? "Sent" : st === "sending" ? "Sending" : d.draft ? "Draft saved" : "Not written yet") + "</span></div>";
    var sw = d.on ? "" : '<div class="note" id="vpmeOff" style="margin:0 0 10px">Switched <b>off</b> (MONTHLY_EMAIL): you can write, save, preview and count, and nothing can be sent, not even a test.</div>';
    var who = '<div class="note" style="margin:0 0 10px">Only people who asked for it on the website form, never players, never anyone who unsubscribed, bounced or is marked do not contact. Each person gets it once this month at most.</div>';
    var fields = '<div class="field"><label for="vpmeSubject">Subject</label><input id="vpmeSubject" type="text" maxlength="120" value="' + esc(dr.subject || "") + '"' + (locked ? " disabled" : "") + "></div>"
      + '<div class="field"><label for="vpmeText">The email (a blank line starts a new paragraph; no links)</label><textarea id="vpmeText" rows="10" maxlength="5000"' + (locked ? " disabled" : "") + ">" + esc(dr.body || "") + "</textarea></div>";
    var info = '<div class="note" style="margin:6px 0 10px">' + meCountText(d)
      + (dr.saved_at ? " Saved by " + esc(dr.saved_by || "") + " " + esc(when(dr.saved_at, true)) + "." : "")
      + (dr.approved_at ? " Approved and sent by " + esc(dr.approved_by || "") + " " + esc(when(dr.approved_at, true)) + ", " + (d.sent != null ? d.sent : (dr.sent_count || 0)) + " sent." : "")
      + (d.failed ? ' <b id="vpmeFailed">' + d.failed + " did not go</b> (the email service refused them" + (st === "sent" ? "; this month's email is finished" : "") + ")." : "")
      + (d.failed && d.refused && d.refused.length ? ' <span id="vpmeRefused" style="overflow-wrap:anywhere">' + d.refused.length + " refused: " + d.refused.map(esc).join(", ")
        + ": they were not sent it. Retry sends them again after 10 minutes. If the email service refuses one again, send it to them by hand: it may give back its first answer for up to 24 hours.</span>" : "")
      + (d.unknown ? ' <b id="vpmeUnknown">' + d.unknown + " maybe sent</b>: check Resend's log for these before the month ends (the email service did not answer, so they are never sent it again on their own)." : "") + "</div>";
    var canSend = d.on && d.can_send && d.draft && st !== "sent" && d.recipients != null && (d.left || 0) > 0;
    var btns = '<div class="rowbetween" style="gap:8px;flex-wrap:wrap">'
      + (locked ? "" : '<button class="btn ghost" id="vpmeSave">Save draft</button>')
      + '<button class="btn ghost" id="vpmePreview">Preview</button>'
      + (d.on && d.can_send && d.draft && st !== "sent" ? '<button class="btn ghost" id="vpmeTest">Send a test to me</button>' : "")
      + (d.on && d.can_send && d.failed && d.recipients != null ? '<button class="btn ghost" id="vpmeRetry">Retry the ' + d.failed + " that did not go</button>" : "")
      + (canSend ? '<button class="btn" id="vpmeSend">' + (st === "sending" ? "Carry on sending (" + d.left + " left)" : "Send to " + d.left + " " + (d.left === 1 ? "person" : "people")) + "</button>" : "")
      + (meCanFinish(d) ? '<button class="btn" id="vpmeFinish" style="min-height:44px">Finish this month (nobody left to send)</button>' : "")
      + (d.can_send && d.unknown && d.recipients != null && !S.meMaybe ? '<button class="btn ghost" id="vpmeMaybe">Show the ' + d.unknown + " maybe sent</button>" : "")
      + (d.draft && d.on && !d.can_send && st !== "sent" ? '<span class="note" style="margin:0">Only an owner login can send the test or press Send.</span>' : "")
      + "</div>" + meMaybeHtml(d);
    return '<div class="panel pad" id="vpmeCard" style="margin-bottom:14px">' + head + sw + who + fields + info + btns
      + '<div class="note" id="vpmeMsg" role="status" style="margin:8px 0 0">' + esc(S.meMsg || "") + "</div>"
      + (S.mePreview ? '<iframe id="vpmeFrame" title="Preview of the monthly email" sandbox="" style="width:100%;height:520px;border:1px solid rgba(255,255,255,.18);border-radius:10px;margin-top:10px;background:#fff"></iframe>' : "")
      + "</div>";
  }
  /* FINISH THIS MONTH (review 28 Dec round 5, SHOULD R5-2): shown exactly when the month is still sending, nobody is left
     to send, nobody is maybe sent and the count could be read. Then nothing else on the card can close the month, and on
     the 1st HQ would stay on it. The press sends nothing. */
  function meCanFinish(d) {
    return !!(d && d.can_send && d.draft && d.draft.status === "sending" && d.recipients != null && d.left === 0 && !d.unknown);
  }
  /* THE MAYBE SENT LIST (review 28 Dec, SHOULD 1): owner only, shown on a tap, never sent again on its own. After checking
     Resend's log, one asked tap settles the TICKED ones (review 28 Dec delta, SHOULD B: a mixed list, so the ones Resend
     shows delivered are marked sent and the one it never took is sent again). Every address starts ticked. */
  function meTicked(mb) {
    if (!mb || !mb.emails) return [];
    return mb.emails.filter(function (e) { return !(mb.off && mb.off[e]); });
  }
  function meMaybeHtml(d) {
    var mb = S.meMaybe;
    if (!mb || !d.can_send || mb.month !== d.month) return "";
    var n = mb.emails.length;
    if (!n) return '<div id="vpmeMaybeWrap"><div class="note" id="vpmeMaybeBox" style="margin:10px 0 0">None are maybe sent now.</div></div>';
    var k = meTicked(mb).length;
    return '<div id="vpmeMaybeWrap"><div class="note" id="vpmeMaybeBox" style="margin:10px 0 0">The email service did not answer for these ' + n + ". Look each one up in Resend's log before you choose: "
      + "tick the ones it shows delivered and mark them as sent; tick the ones it does not show and send them again. Anyone Resend did take gets it twice if sent again.</div>"
      + '<ul id="vpmeMaybeList" style="margin:6px 0 8px;padding-left:0;list-style:none;overflow-wrap:anywhere">' + mb.emails.map(function (e) {
        return '<li><label style="display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer"><input type="checkbox" class="vpmeTick" data-vpme-email="' + esc(e) + '"'
          + (mb.off && mb.off[e] ? "" : " checked") + ' style="width:22px;height:22px;flex:none;margin:0"><span style="min-width:0">' + esc(e) + "</span></label></li>";
      }).join("") + "</ul>"
      + (mb.settle ? "" : '<div class="note" style="margin:0 0 8px">One was claimed in the last 10 minutes and may still be going. Check again in 10 minutes.</div>')
      + (mb.settle && !k ? '<div class="note" id="vpmeNoTick" style="margin:0 0 8px">Tick at least one to settle it.</div>' : "")
      + '<div class="rowbetween" style="gap:8px;flex-wrap:wrap">'
      + (mb.settle && k ? '<button class="btn ghost" id="vpmeMaybeSent">I checked: mark these ' + k + " as sent</button>" : "")
      + (mb.settle && k && d.on ? '<button class="btn ghost" id="vpmeMaybeAgain">I checked: send these ' + k + " again</button>" : "")
      + "</div></div>";
  }
  /* A tick changed: only the maybe box is drawn again (the words in the card are left as they are). */
  function meTick(el) {
    var mb = S.meMaybe, e = el && el.getAttribute && el.getAttribute("data-vpme-email");
    if (!mb || !e) return;
    mb.off = mb.off || {};
    if (el.checked) delete mb.off[e]; else mb.off[e] = true;
    var w = $("vpmeMaybeWrap");
    if (w && S.me) w.outerHTML = meMaybeHtml(S.me);
  }
  /* What the message line says after a press. It never says "All sent" while people are left (review 28 Dec, SHOULD 3),
     and it shows the Worker's note when there is one. */
  function meResult(r) {
    if (r.cancelled) return "Not sent.";
    if (r.error) return r.error + " (" + r.sent + " sent before it stopped.)";
    if (r.failed) return r.sent + (r.done ? " sent. " : " sent, then it stopped. ") + (r.note || "Try again in a few minutes.");
    if (r.again) return (r.note ? r.note + " " : "") + "Sent again to " + r.sent + "."
      + (r.left > 0 ? " " + r.left + " still to go: tap Carry on sending when you are ready." : "");
    if (r.done && !(r.left > 0)) return r.sent ? "All sent: " + r.sent + " this time." + (r.note ? " " + r.note : "")
      : (r.note || "Nothing was sent this time: this month's email is finished.");   // never "All sent: 0" (round 5, NIT R5-2)
    return (r.note ? r.note + " " : "") + r.sent + " sent this time. "
      + (r.left > 0 ? r.left + " still to go: press Carry on sending." : r.note ? "" : "Some could not go just now: press Carry on sending.");
  }
  /* SEND, ASKED FIRST, THEN BATCH AFTER BATCH until the Worker says none are left. Every press carries the month of the
     email on screen. Stops on any error, when a press sends nobody (so a claim that cannot be written never spins), and
     as soon as a press has an email the service refused (review MUST: never press on into an outage or a rate limit).
     kind 'retry': the first press asks the Worker to send again the ones that did not go. ask: confirm(); post: the Worker. */
  function sendAll(d, ask, postFn, onStep, kind, emails) {
    var dr = (d && d.draft) || {};
    var retry = kind === "retry", again = kind === "maybe_again";
    var n = retry ? (d && d.failed) : again ? (emails || []).length : (d && d.left);
    var q = retry ? "Send \"" + dr.subject + "\" again to the " + n + " it did not go to?\n\nNobody who got it gets it twice."
      : again ? "Send \"" + dr.subject + "\" again to the " + n + " maybe sent you ticked?\n\nOnly these " + n + ", nobody else. Only if Resend's log shows they did not go: anyone Resend did take gets it twice."
      : "Send \"" + dr.subject + "\" to " + n + " " + (n === 1 ? "person" : "people") + " now?\n\nThis cannot be undone. Each person gets it once this month.";
    if (again && !n) return Promise.resolve({ cancelled: true, sent: 0 });
    var total = 0, rounds = 0;
    function step() {
      var body = { action: rounds === 0 && retry ? "retry" : "send", confirm: true, subject: dr.subject, body: dr.body, month: d.month };
      if (rounds === 0 && again) { body.action = "maybe_again"; body.emails = emails.slice(); }
      return postFn("/admin/monthly-email", body).then(function (r) {
        rounds++;
        if (!r || r.error) return { error: (r && r.error) || "That did not go through.", sent: total };
        total += r.sent || 0;
        if (onStep) onStep(total, r.left);
        if (r.failed || r.unknown) return { stopped: true, failed: true, done: !!r.done && !r.unknown, sent: total, left: r.left, note: r.error_note || "" };
        if (r.done) return { done: true, sent: total, left: r.left, note: r.note || "" };
        /* "send these N again" is one round: only those N, then it stops (review 28 Dec delta, SHOULD A). */
        if (again) return { again: true, stopped: true, sent: total, left: r.left, note: r.note || "" };
        if (!r.sent || rounds >= 200) return { stopped: true, sent: total, left: r.left, note: r.note || "" };
        return step();
      });
    }
    /* Asked on the page (vp-ask.js), so the answer comes later; only a plain yes sends. */
    return Promise.resolve(ask(q)).then(function (y) { return y === true ? step() : { cancelled: true, sent: 0 }; });
  }
  /* On the page, never a native confirm() (release-check). No vp-ask.js = no answer = nothing done. */
  function meAsk(q, yes) { return root.vpAsk ? Promise.resolve(root.vpAsk(q, { yes: yes, no: "Cancel", focusNo: true })).then(function (y) { return y === true; }) : Promise.resolve(false); }
  /* The Finish confirm: honest about what it does (sends nothing) and what it leaves (refused ones stay refused). */
  function meFinishAsk(d) {
    var f = (d && d.failed) || 0;
    return "Mark " + (d.month_name || "this month") + "'s email as finished?\n\nThis sends nothing. Nobody on the list is still to go and nobody is maybe sent."
      + (f ? " The " + f + " refused stay refused: Retry can still send " + (f === 1 ? "it" : "them") + " again." : "")
      + " On the 1st, HQ then moves on to the new month.";
  }
  /* What the line says after "mark these as sent": the number the Worker really changed (review 28 Dec delta, NIT 1). */
  function meMarkedText(r) {
    if (r.error) return r.error;
    if (r.marked === 0) return "None marked: they were already settled, maybe in another tab.";
    return r.marked == null ? "Marked as sent." : r.marked + " marked as sent.";
  }
  function meFields() {
    return { subject: ($("vpmeSubject") || {}).value || "", body: ($("vpmeText") || {}).value || "" };
  }
  function meDraw() {
    var box = $("vpmeBox"); if (!box) return;
    box.innerHTML = meHtml(S.me);
    var f = $("vpmeFrame"); if (f) f.setAttribute("srcdoc", S.mePreview);
  }
  function meLoad() {
    return post("/admin/monthly-email", { action: "get" }).then(function (d) {
      if (d._status === 401 || d._status === 403) { S.me = null; meDraw(); return d; }
      S.me = d; meDraw(); return d;
    });
  }
  function meSay(t) { S.meMsg = t || ""; var m = $("vpmeMsg"); if (m) m.textContent = S.meMsg; }
  function meClick(t) {
    if (S.meBusy) return;
    var f = meFields();
    if (t.id === "vpmeSave") {
      S.meBusy = true; meSay("Saving...");
      return post("/admin/monthly-email", { action: "save", subject: f.subject, body: f.body }).then(function (r) {
        S.meBusy = false; S.meMsg = r.error ? r.error : "Saved."; return meLoad();
      });
    }
    if (t.id === "vpmePreview") {
      S.meBusy = true; meSay("Building the preview...");
      return post("/admin/monthly-email", { action: "preview", subject: f.subject, body: f.body }).then(function (r) {
        S.meBusy = false;
        if (r.error) { S.mePreview = ""; meSay(r.error); return r; }
        S.mePreview = r.html || ""; S.meMsg = "Preview of exactly what goes (your words as they are on screen, unsaved changes included)."; meDraw(); return r;
      });
    }
    if (t.id === "vpmeTest") {
      S.meBusy = true; meSay("Sending a test to you...");
      return post("/admin/monthly-email", { action: "test" }).then(function (r) {
        S.meBusy = false; meSay(r.error ? r.error : "Test sent to " + r.to + ". It is the saved version."); return r;
      });
    }
    if (t.id === "vpmeMaybe") {
      var dm = S.me;
      if (!dm) return;
      S.meBusy = true; meSay("Getting the maybe sent list...");
      return post("/admin/monthly-email", { action: "maybe", month: dm.month }).then(function (r) {
        S.meBusy = false;
        if (r.error) { S.meMaybe = null; meSay(r.error); return r; }
        S.meMaybe = { month: r.month, emails: r.emails || [], settle: !!r.settle }; S.meMsg = ""; meDraw(); return r;
      });
    }
    if (t.id === "vpmeMaybeSent") {
      var dk = S.me, mk = S.meMaybe;
      var tk = meTicked(mk);
      if (!dk || !mk || !tk.length) return;
      S.meBusy = true;
      return meAsk("Mark these " + tk.length + " as sent?\n\nOnly if Resend's log shows each one went. They are not sent it again this month.", "Mark as sent").then(function (y) {
        if (!y) { S.meBusy = false; meSay("Nothing changed."); return; }
        meSay("Marking them as sent...");
        return post("/admin/monthly-email", { action: "maybe_sent", month: dk.month, confirm: true, emails: tk }).then(function (r) {
          S.meBusy = false; S.meMaybe = null; S.meMsg = meMarkedText(r); return meLoad();
        });
      });
    }
    if (t.id === "vpmeFinish") {
      var dz = S.me;
      if (!dz || !meCanFinish(dz)) return;
      S.meBusy = true;
      return meAsk(meFinishAsk(dz), "Finish this month").then(function (y) {
        if (!y) { S.meBusy = false; meSay("Nothing changed."); return; }
        meSay("Finishing this month...");
        return post("/admin/monthly-email", { action: "finish", month: dz.month, confirm: true }).then(function (r) {
          S.meBusy = false; S.meMsg = r.error ? r.error : (r.note || "This month's email is marked finished."); return meLoad();
        });
      });
    }
    if (t.id === "vpmeSend" || t.id === "vpmeRetry" || t.id === "vpmeMaybeAgain") {
      var d = S.me;
      if (!d || !d.draft) return;
      if (f.subject !== d.draft.subject || f.body !== d.draft.body) { meSay("Save your changes and check the preview before you send."); return; }
      var kind = t.id === "vpmeRetry" ? "retry" : t.id === "vpmeMaybeAgain" ? "maybe_again" : "send";
      if (kind === "maybe_again" && !meTicked(S.meMaybe).length) return;
      S.meBusy = true;
      return sendAll(d, function (q) { return meAsk(q, "Send"); }, post, function (n, left) { meSay(n + " sent so far" + (left ? ", " + left + " to go..." : ".")); }, kind, kind === "maybe_again" ? meTicked(S.meMaybe) : null).then(function (r) {
        S.meBusy = false; S.meMaybe = null;
        S.meMsg = meResult(r);
        return meLoad();
      });
    }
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
        if (r.status === 404 && !j.error) j.error = "Subscribers is not on the Worker yet (deploy venueplay-api-FULL.js, after migration 134).";
        if (!r.ok && !j.error) j.error = "That did not go through (" + r.status + "). Try again.";
        return j;
      });
    }).catch(function () { return { error: "Could not reach the server. Try again in a minute." }; });
  }

  function setCount(d) {
    var b = $("vpsTab"); if (!b) return;
    var week = Date.now() - 7 * 86400000;
    var n = ((d && d.subscribers) || []).filter(function (r) { return Date.parse(r.created_at) >= week && (r.state === "active" || r.state === "resubscribed"); }).length;
    var sp = b.querySelector(".tabcount");
    if (!sp) { sp = doc.createElement("span"); sp.className = "hdbadge tabcount"; b.appendChild(sp); }
    sp.textContent = n > 99 ? "99+" : String(n);
    sp.hidden = !n;
    sp.setAttribute("aria-label", n + " new this week");
  }
  function addPane() {
    if ($("paneSubscribers")) return;
    var host = $("paneVenues") ? $("paneVenues").parentNode : doc.body;
    var p = doc.createElement("div"); p.id = "paneSubscribers"; p.className = "hidden";
    p.innerHTML = "<style>"
      + ".badge.vpsb-active{background:rgba(53,208,127,.12);color:var(--win);border:1px solid rgba(53,208,127,.4)}"
      + ".badge.vpsb-held{background:rgba(245,165,36,.14);color:var(--roll);border:1px solid rgba(245,165,36,.4)}"
      + ".badge.vpsb-resubscribed{background:rgba(53,208,127,.12);color:var(--win);border:1px dashed rgba(53,208,127,.55)}"
      + ".badge.vpsb-unsubscribed{background:rgba(154,154,164,.10);color:var(--faint);border:1px solid rgba(154,154,164,.3)}"
      + ".badge.vpsb-pro{background:rgba(255,31,142,.12);color:var(--pink);border:1px solid rgba(255,31,142,.45)}"
      + ".badge.vpsb-ven{background:rgba(255,255,255,.06);color:var(--text);border:1px solid rgba(255,255,255,.18)}"
      + ".vpstable td,.vpsweeks td{vertical-align:top;overflow-wrap:anywhere}"
      + "#paneSubscribers .stats{grid-template-columns:repeat(4,minmax(0,1fr))}"
      + "@media (max-width:640px){#paneSubscribers .stats{grid-template-columns:repeat(2,minmax(0,1fr))}}"
      + "#vpmeCard .btn{min-height:44px}"   /* review 28 Dec SHOULD 2: a thumb-sized button on a phone */
      + "</style><div id=\"vpmeBox\"></div><div id=\"vpsBody\"><div class=\"note\">Loading website sign-ups...</div></div>";
    host.insertBefore(p, $("paneLive") || null);
    p.addEventListener("click", onClick);
    p.addEventListener("change", function (e) {
      if (e.target && e.target.id === "vpsFilter") { S.filter = e.target.value; draw(); }
      else if (e.target && e.target.classList && e.target.classList.contains("vpmeTick")) meTick(e.target);
    });
  }
  function draw() { var body = $("vpsBody"); if (body && S.data) body.innerHTML = listHtml(S.data); }
  function load() {
    if (S.loading) return S.loading;
    S.loading = post("/admin/subscribers", {}).then(function (d) {
      S.loading = false;
      var tab = $("vpsTab");
      if (d._status === 401 || d._status === 403) { if (tab) tab.hidden = true; return d; }   // not for this HQ role
      if (tab) tab.hidden = false;
      S.data = d; setCount(d); draw();
      meLoad();
      return d;
    });
    return S.loading;
  }
  function exportCsv(btn) {
    var msg = $("vpsMsg");
    btn.disabled = true; btn.textContent = "Getting it...";
    return post("/admin/subscribers/export", {}).then(function (r) {
      btn.disabled = false; btn.textContent = "Export CSV";
      if (r.error) { if (msg) msg.textContent = r.error; return r; }
      try {
        var blob = new root.Blob([r.csv], { type: "text/csv;charset=utf-8" });
        var a = doc.createElement("a"); a.href = root.URL.createObjectURL(blob);
        a.download = "venueplay-subscribers-" + new Date().toISOString().slice(0, 10) + ".csv";
        doc.body.appendChild(a); a.click();
        root.setTimeout(function () { root.URL.revokeObjectURL(a.href); a.remove(); }, 0);
      } catch (e) {}
      if (msg) msg.textContent = r.count + (r.count === 1 ? " subscriber" : " subscribers") + " exported.";
      S.lastCsv = r.csv;
      return r;
    });
  }
  function onClick(e) {
    var t = e.target.closest && e.target.closest("button"); if (!t) return;
    if (/^vpme/.test(t.id)) { meClick(t); return; }
    if (t.id === "vpsRefresh") { load(); return; }
    if (t.id === "vpsExport") { exportCsv(t); }
  }
  function start() {
    if (!$("hqNav")) return;
    addPane();
    $("hqNav").addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("button");
      if (b && b.getAttribute("data-pane") === "subscribers") load();
    });
    var tries = 0;
    (function wait() {
      try { if (root.VP && root.VP.getClient) { token().then(function (t) { if (t) load(); else if (tries++ < 40) root.setTimeout(wait, 500); }); return; } } catch (e) {}
      if (tries++ < 40) root.setTimeout(wait, 500);
    })();
  }

  root.VPSubscribers = { load: load, _t: { S: S, listHtml: listHtml, matchHtml: matchHtml, meHtml: meHtml, sendAll: sendAll, meResult: meResult, meTicked: meTicked, meTick: meTick, meMarkedText: meMarkedText, meCanFinish: meCanFinish, meFinishAsk: meFinishAsk, meClick: meClick } };
  if (doc && doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start); else if (doc) start();
})(typeof window !== "undefined" ? window : this);
