/* ============================================================================
   HQ > SUPPORT > FEEDBACK (INBOX 936, Dean 27 Nov 2026: "I've submitted feedback in games, where's that?").
   Loaded by app/hq.html with one line; started by VPFeedbackHQ.init({ post, venues }) with hq.html's own workerPost and
   its venue list, so this file has no login of its own.

   What players said after a game, newest first, from POST /admin/feedback (the Worker's vpaHandleFeedbackHq, HQ only:
   any signed-in Gflam admin; a venue login or no login is refused there with 401 or 403). Each note shows the venue, the
   game, the night, the rating, the tags and the player's own words, and "wants a reply" with its help desk ticket.
   Filters: month, venue, game (sent to the Worker, which does the filtering).

   WHO SEES WHAT (memory "Player feedback rules", 1 Nov 2026): a venue sees only COUNTS of "Loved it" and "Good". HQ sees
   everything, here. PLAYER ID (Dean, 16 Nov 2026, Jobs row 458; ported 14 Dec, migration 265): a note from a signed-in phone
   carries the player's id so HQ can look that player up; the id only, never a name. The route never returns an email or a name: "wants a reply" means the player ticked the box and left an
   email, and that email lives only on the help desk ticket, to answer this feedback and nothing else.

   A PLAYER'S WORDS ARE NEVER HTML. Every note, tag and venue name goes in with textContent, never innerHTML.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  var H = { post: null, venues: function () { return []; }, showTest: function () { return false; } };
  var S = { month: "", venue: "", game: "", loading: false, opened: false, seq: 0 };
  var RATING = { 3: "Loved it", 2: "Good", 1: "Not for me" };
  var GAMES = [["", "All games"], ["trivia", "Trivia"], ["musical_bingo", "Musical bingo"], ["bingo", "Bingo"]];
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  /* ---- pure: no page, no network (tools/test-hq-feedback.js runs these) ---- */
  /* The month in Brisbane, "YYYY-MM", for a time in ms. */
  function brisMonth(ms) {
    var d = new Date(ms + 10 * 3600 * 1000);   // Brisbane is UTC+10 all year (no daylight saving)
    return d.getUTCFullYear() + "-" + ("0" + (d.getUTCMonth() + 1)).slice(-2);
  }
  /* The last n months, newest first, as [value, words]. */
  function monthsBack(ms, n) {
    var m = brisMonth(ms), y = +m.slice(0, 4), mo = +m.slice(5, 7), out = [];
    for (var i = 0; i < n; i++) {
      out.push([y + "-" + ("0" + mo).slice(-2), MONTH_LONG[mo - 1] + " " + y]);
      mo--; if (mo < 1) { mo = 12; y--; }
    }
    return out;
  }
  /* What the Worker is asked for: only filters it knows, only well-formed ones. */
  function requestFor(st) {
    var b = {};
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(st.month || ""))) b.month = st.month;
    if (/^[0-9a-fA-F-]{36}$/.test(String(st.venue || ""))) b.venue_id = st.venue;
    var g = String(st.game || "");
    for (var i = 0; i < GAMES.length; i++) if (GAMES[i][0] && GAMES[i][0] === g) b.format = g;
    if (st.includeTest === true) b.include_test = true;   // row 949b: HQ's "Show test venues" puts test and house venues back
    return b;
  }
  /* "#help-123" opens that ticket (vp-helpdesk-hq.js); a ticket the Worker could not number goes to the help desk list. */
  function ticketHref(n) {
    var no = n && n.ticket_no != null ? parseInt(n.ticket_no, 10) : NaN;
    if (isFinite(no) && no > 0) return "#help-" + no;
    return n && n.has_ticket ? "#helpdesk" : "";
  }
  function nightWords(night) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(night || ""));
    return m ? (+m[3]) + " " + MON[+m[2] - 1] + " " + m[1] : "";
  }
  /* One note, as the plain strings the card shows. Nothing here is HTML. */
  function noteView(n) {
    n = n || {};
    var href = ticketHref(n);
    var reply = "";
    if (n.wants_reply) reply = href === "#helpdesk" ? "Wants a reply: ticket in the help desk"
      : href ? "Wants a reply: ticket #" + href.slice(6) : "Wants a reply (no ticket was made)";
    return {
      venue: String(n.venue || "A venue") + (n.state ? " (" + n.state + ")" : ""),
      game: String(n.format || "game"),
      night: nightWords(n.night),
      rating: RATING[n.rating] || "Rated",
      ratingKey: n.rating === 3 ? "loved" : n.rating === 2 ? "good" : "bad",
      tags: (n.tags || []).map(String).join(", "),
      note: String(n.note || ""),
      reply: reply, href: href,
      player: /^[0-9a-fA-F-]{36}$/.test(String(n.player_id || "")) ? "Player ID: " + String(n.player_id) : ""
    };
  }
  /* Row 949b (HQ numbers audit, finding 5): what the totals leave out, in words. Test and house venues (ours) are not
     player sentiment, so the all-venues totals leave them out; one picked venue is shown whole and says what it is. */
  function leftOutWords(r) {
    r = r || {};
    var lo = r.left_out, p = r.picked;
    if (p && p.test) return "A test venue: its ratings are not in the all-venues totals.";
    if (p && p.house) return "A house venue (ours): its ratings are not in the all-venues totals.";
    if (lo && lo.ratings) return "Not counted: " + lo.ratings + (lo.ratings === 1 ? " rating" : " ratings") + " at test or house venues"
      + " (" + lo.test + " test, " + lo.house + " house). Pick the venue, or tick Show test venues, to see them.";
    return "";
  }
  function emptyWords(st, venueName) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(st.month || "")), when = m ? MONTH_LONG[+m[2] - 1] + " " + m[1] : "this month";
    var g = ""; GAMES.forEach(function (x) { if (x[0] && x[0] === st.game) g = x[1].toLowerCase() + " "; });
    return "No player " + g + "feedback for " + when + (venueName ? " at " + venueName : "") + ".";
  }

  /* ---- the page ---- */
  function $(id) { return doc.getElementById(id); }
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function shell() {
    var pane = $("paneFeedback"); if (!pane || pane.getAttribute("data-built")) return;
    pane.setAttribute("data-built", "1");
    S.month = brisMonth(Date.now());
    var months = monthsBack(Date.now(), 12).map(function (m) { return '<option value="' + m[0] + '"' + (m[0] === S.month ? " selected" : "") + ">" + m[1] + "</option>"; }).join("");
    var games = GAMES.map(function (g) { return '<option value="' + g[0] + '">' + g[1] + "</option>"; }).join("");
    /* Static markup only: no player text goes through this innerHTML. */
    pane.innerHTML =
      '<style>'
      + '#fbFilters{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}'
      + '#fbFilters select,#fbFilters button{min-height:44px;flex:1 1 140px;max-width:100%;box-sizing:border-box}'
      + '#fbFilters button{flex:0 0 auto}'
      + '#fbList{display:flex;flex-direction:column;gap:10px}'
      + '.fbcard{padding:14px;min-width:0}'
      + '.fbcard .fbtop{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;font-size:13px}'
      + '.fbcard .fbwhere{font-weight:700;color:var(--white);overflow-wrap:anywhere;min-width:0}'
      + '.fbcard .fbwhen{color:var(--muted);font-size:12px}'
      + '.fbcard .fbrate{font-size:11px;font-weight:700;padding:3px 9px;border-radius:20px;white-space:nowrap}'
      + '.fbrate.loved{background:rgba(53,208,127,.16);color:var(--win)}'
      + '.fbrate.good{background:rgba(255,194,75,.16);color:var(--gold)}'
      + '.fbrate.bad{background:rgba(255,90,90,.16);color:#FF8A8A}'
      + '.fbcard .fbtags{color:var(--muted);font-size:12.5px;margin-top:8px;overflow-wrap:anywhere}'
      + '.fbcard .fbnote{margin-top:8px;font-size:14px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}'
      + '.fbcard .fbplayer{color:var(--muted);font-size:12px;margin-top:8px;overflow-wrap:anywhere;user-select:all}'
      + '.fbcard .fbreply{display:inline-flex;align-items:center;min-height:44px;margin-top:6px;font-size:13px;font-weight:700;color:var(--gold)}'
      + '#paneFeedback{max-width:100%;overflow-x:hidden}'
      + '</style>'
      + '<div class="lblk" style="margin-top:0">Player feedback: what players said after a game</div>'
      + '<div id="fbFilters">'
      + '<select id="fbMonth" aria-label="Month">' + months + '</select>'
      + '<select id="fbVenue" aria-label="Venue"><option value="">All venues</option></select>'
      + '<select id="fbGame" aria-label="Game">' + games + '</select>'
      + '<button class="mini" id="fbRefresh" type="button">Refresh</button>'
      + '</div>'
      + '<div class="note" id="fbHidden" style="margin:0 0 8px;display:none"></div>'
      + '<div class="panel pad" id="fbTotals" style="margin-bottom:10px"><div class="note" style="margin:0">Reading&hellip;</div></div>'
      + '<div id="fbList"></div>'
      + '<p class="note">Newest first. Ratings with no words are counted above and not listed. "Wants a reply" means the player ticked the box and left an email; '
      + 'the email is only on the help desk ticket, to answer this feedback and nothing else. Venues never see this page: they see only counts of Loved it and Good.</p>';
    fillVenues();
    $("fbMonth").addEventListener("change", function () { S.month = this.value; load(); });
    $("fbVenue").addEventListener("change", function () { S.venue = this.value; load(); });
    $("fbGame").addEventListener("change", function () { S.game = this.value; load(); });
    $("fbRefresh").addEventListener("click", load);
  }
  /* Test and house venues (v.test, set by hq.html's list from the same rule as the rows) are out of the dropdown unless
     "Show test venues" is ticked, as they are out of the totals. A venue with no flag shows. Rebuilt on every load, so the tick changes it. */
  function fillVenues() {
    var sel = $("fbVenue"); if (!sel) return;
    var show = !!H.showTest(), all = (H.venues() || []).filter(function (v) { return v && v.id; }), list = all.filter(function (v) { return show || !v.test; });
    var hint = $("fbHidden");
    if (hint) { var n = all.length - list.length; hint.textContent = n > 0 ? "Test venues are hidden. Tick Show test venues to see them." : ""; hint.style.display = n > 0 ? "" : "none"; }
    while (sel.options.length > 1) sel.removeChild(sel.options[sel.options.length - 1]);
    list.slice().sort(function (a, b) { return String(a.name || "").localeCompare(String(b.name || "")); }).forEach(function (v) {
      var o = doc.createElement("option"); o.value = String(v.id); o.textContent = String(v.name || "(no name)"); sel.appendChild(o);
    });
    var keep = list.some(function (v) { return String(v.id) === String(S.venue || ""); });
    if (!keep) S.venue = "";
    sel.value = S.venue || "";
  }
  function venueName(id) {
    var list = H.venues() || [];
    for (var i = 0; i < list.length; i++) if (list[i] && String(list[i].id) === String(id)) return String(list[i].name || "");
    return "";
  }
  function card(n) {
    var v = noteView(n), c = el("div", "panel fbcard");
    c.setAttribute("data-fbnote", "");
    var top = el("div", "fbtop");
    top.appendChild(el("span", "fbwhere", v.venue + " · " + v.game));
    top.appendChild(el("span", "fbrate " + v.ratingKey, v.rating));
    if (v.night) top.appendChild(el("span", "fbwhen", v.night));
    c.appendChild(top);
    if (v.tags) c.appendChild(el("div", "fbtags", v.tags));
    if (v.note) c.appendChild(el("div", "fbnote", v.note));
    if (v.player) c.appendChild(el("div", "fbplayer", v.player));
    if (v.reply) {
      if (v.href) { var a = el("a", "fbreply", v.reply); a.setAttribute("href", v.href); c.appendChild(a); a.addEventListener("click", function (e) { openReply(v.href, e); }); }
      else c.appendChild(el("div", "fbreply", v.reply));
    }
    return c;
  }
  /* The reply link opens its ticket straight away and still puts it in the address bar. A plain link to "#help-1042" does
     nothing when the bar already says #help-1042 (no hashchange), and "#helpdesk" had no listener at all (review 936). */
  function openReply(href, e) {
    var hd = root.VPHelpdesk;
    if (!hd || typeof hd.openHash !== "function") return;   // no help desk script yet: the plain link does what it can
    if (e && e.preventDefault) e.preventDefault();
    try { root.history.pushState(null, "", href); } catch (x) {}   // pushState fires no hashchange, so nothing opens twice
    hd.openHash(href);
  }
  function paint(r) {
    var tot = $("fbTotals"), list = $("fbList");
    tot.textContent = ""; list.textContent = "";
    var t = r.total || {};
    var line = el("div", null, "Loved it " + (t.loved || 0) + " · Good " + (t.good || 0) + " · Not for me " + (t.not_for_me || 0)
      + " · " + (t.ratings || 0) + (t.ratings === 1 ? " rating" : " ratings"));
    line.style.fontWeight = "700";
    tot.appendChild(line);
    var lw = leftOutWords(r);
    if (lw) { var lo = el("div", "note", lw); lo.id = "fbLeftOut"; tot.appendChild(lo); }
    if (r.missing_notes_table) tot.appendChild(el("div", "note", "The notes table is not on this database yet, so only the ratings are counted."));
    if (r.needs_player_id_migration) tot.appendChild(el("div", "note", "Player IDs show here once migration 265 is run."));
    if (r.notes_capped) tot.appendChild(el("div", "note", "Showing the newest 500 notes. Pick a venue or a game to see the rest."));
    var notes = r.notes || [];
    if (!notes.length) { var e = el("div", "panel pad note", emptyWords(S, venueName(S.venue))); e.id = "fbEmpty"; e.style.margin = "0"; list.appendChild(e); return; }
    notes.forEach(function (n) { list.appendChild(card(n)); });
  }
  function load() {
    if (!H.post) return;
    fillVenues();
    var my = ++S.seq;   // a slower answer for an older filter never paints over a newer one
    $("fbTotals").textContent = ""; $("fbTotals").appendChild(el("div", "note", "Reading…"));
    S.includeTest = !!H.showTest();
    H.post("/admin/feedback", requestFor(S)).then(function (r) {
      if (my !== S.seq) return;
      if (!r || r.error) { $("fbList").textContent = ""; $("fbTotals").textContent = ""; $("fbTotals").appendChild(el("div", "note", (r && r.error) || "Could not load the feedback. Please try again.")); return; }
      paint(r);
    }, function () { if (my === S.seq) { $("fbTotals").textContent = ""; $("fbTotals").appendChild(el("div", "note", "Could not load the feedback. Please try again.")); } });
  }
  root.VPFeedbackHQ = {
    init: function (h) { H.post = h.post; if (h.venues) H.venues = h.venues; if (h.showTest) H.showTest = h.showTest; return root.VPFeedbackHQ; },
    reload: function () { if (S.opened) load(); },
    open: function () { shell(); if (!S.opened) { S.opened = true; load(); } },
    brisMonth: brisMonth, monthsBack: monthsBack, requestFor: requestFor, ticketHref: ticketHref, noteView: noteView, emptyWords: emptyWords, leftOutWords: leftOutWords,
    _state: S
  };
})(window);
