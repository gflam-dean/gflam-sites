/* ============================================================================
   HQ > REPORTS (Dean, 31 Oct 2026). Loaded by app/hq.html with one line; started by
   VPReports.init({ post, isOwner, showTest }) with hq.html's own workerPost, so this file has no
   login of its own.

   "we should definitely work on some sort of reports for us and also for the venue". One month,
   every venue: the totals for sales, who is trending down (worth a call), a row per venue, and the
   "What's new at VenuePlay" words that go into every venue's one email a month.

   The numbers are the billing Worker's (POST /admin/month-report, vprMonth): the same function
   that writes each venue's email and its own report page, so HQ and a venue cannot disagree.
   HQ shows the STORED copy (migration 136), made at 2am on the 1st, so opening this tab during a
   game night reads one row, never 13 months of every venue (Dean, 31 Oct 2026). "Refresh this month"
   (owner or accounts) works it out again on that tap and keeps it.
   Test venues (a test name or slug, or marked test in HQ) are left out of every total and shown
   in the table only when the header's "Show test venues" is ticked. Counts only, no player.
   Row 949c (28 Nov 2026): a night needs a real player (the Insights rule); a night with a game and nobody real is an
   "Empty or test-only night", its own tile. House venues (ours, marked in HQ) are out of the totals too and stay in the
   table, tagged. Each left-out group is added up on its own "Not counted" line. A stored copy made before this (no
   nights_rule) is said to be made under the old rule, with Refresh to recount. All of it is HQ's: the venue's own email
   and report page are not changed by any of this.
   The news: POST /admin/month-news (get, save, preview); saving is owner or accounts only, and
   until migration 133 is run the Worker says so and nothing is kept.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  var H = { post: null, isOwner: function () { return false; }, showTest: function () { return false; } };
  var S = { month: null, data: null, loading: false, news: null };
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var WORDS = { bingo90: "bingo", musical_bingo: "musical bingo", trivia: "trivia", raffle: "raffle", members_draw: "members draw" };
  function rpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return doc.getElementById(id); }
  function n(x) { return Number(x || 0).toLocaleString("en-AU"); }
  function monthWords(m) { return m ? MONTHS[+m.slice(5, 7) - 1] + " " + m.slice(0, 4) : ""; }
  function nightWords(d) { return d ? (+d.slice(8, 10)) + " " + MONTHS[+d.slice(5, 7) - 1] : ""; }
  function lastMonths() {
    var out = [], d = new Date(Date.now() + 8 * 3600 * 1000);       // Brisbane, on the 2am clock
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    for (var i = 0; i < 13; i++) { out.push(y + "-" + ("0" + m).slice(-2)); m--; if (!m) { m = 12; y--; } }
    return out;
  }
  function delta(c) {
    if (!c || (!c.now && !c.was)) return "&nbsp;";
    if (!c.was) return "new this month";
    if (c.was < 10 || Math.abs(c.now - c.was) > c.was * 3) return (c.now >= c.was ? "&#9650; " : "&#9660; ") + "from " + n(c.was) + " last month";
    var pct = Math.round((c.now - c.was) / c.was * 100);
    return (pct >= 0 ? "&#9650; " : "&#9660; ") + Math.abs(pct) + "% on last month";
  }

  function shell() {
    var pane = $("paneReports"); if (!pane || pane.getAttribute("data-built")) return;
    pane.setAttribute("data-built", "1");
    var months = lastMonths();
    pane.innerHTML =
      '<div class="rowbetween"><div class="lblk" style="margin:0">Monthly report, every venue</div>'
      + '<select id="rpMonth" class="sp" aria-label="Month">' + months.map(function (m, i) { return '<option value="' + m + '"' + (i === 1 ? " selected" : "") + '>' + rpEsc(monthWords(m)) + (i === 0 ? " (so far)" : "") + '</option>'; }).join("") + '</select>'
      + '<button class="mini" id="rpRefresh">Refresh</button></div>'
      + '<div class="lblk">Sign-ups from gflam.com.au</div>'
      + '<div class="panel pad" id="rpSources"><div class="note" style="margin:0">Counting&hellip;</div></div>'
      + '<div class="lblk">What venues play</div>'
      + '<div class="panel pad" id="rpGames"><div class="note" style="margin:0">Counting&hellip;</div></div>'
      + '<div id="rpBody"><div class="note">Adding it up&hellip;</div></div>'
      + '<div class="lblk">How venues rate us, from their receipts</div>'
      + '<div class="panel" id="rpRatings"><div class="note" style="margin:0;padding:14px 18px">Loading&hellip;</div></div>'
      + '<div class="panel pad" id="rpRatingAlerts"><div class="note" style="margin:0">Loading&hellip;</div></div>'
      + '<div class="lblk">What\'s new at venueplay, in every venue\'s email</div>'
      + '<div class="panel pad" id="rpNews"><div class="note" style="margin:0">Loading&hellip;</div></div>';
    $("rpMonth").addEventListener("change", function () { S.month = this.value; load(); loadNews(); loadGames(); });
    $("rpRefresh").addEventListener("click", function () { load(); });
    S.month = $("rpMonth").value;
  }

  function madeLine(d) {
    var when = "";
    try { when = new Date(d.made_at).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch (e) {}
    return '<div class="rowbetween" style="margin:0 0 12px"><div class="note" style="margin:0">'
      + (d.stored ? "Stored copy, made " + rpEsc(when) + (d.made_by ? " by " + rpEsc(d.made_by) : "") + "." : (d.totals ? "Worked out just now, " + rpEsc(when) + "." : ""))
      + (d.note ? ' <span style="color:var(--gold)">' + rpEsc(d.note) + '</span>' : "") + '</div>'
      + (d.can_refresh ? '<button class="mini sp" id="rpRemake" title="Reads every venue: best outside game nights">Refresh this month</button>' : "") + '</div>';
  }
  function bindRemake() { var b = $("rpRemake"); if (b) b.addEventListener("click", function () { load(true); }); }
  function render() {
    var d = S.data, box = $("rpBody"); if (!d || !box) return;
    if (!d.totals) {
      box.innerHTML = madeLine(d) + '<div class="panel pad"><p class="note" style="margin:0">Nothing stored for ' + rpEsc(monthWords(d.month)) + ' yet.'
        + (d.can_refresh ? ' Refresh this month works it out now (it reads every venue, so it is best outside a game night).' : ' An owner or accounts login can make it with Refresh this month.') + '</p></div>';
      bindRemake(); return;
    }
    var t = d.totals, c = d.compare, newRule = d.nights_rule === "players";
    var tiles = [
      [newRule ? "Venues with players" : "Venues with a night", n(t.venues_with_nights), newRule ? "at least one real player" : "ran at least one game (old copy)"],
      [newRule ? "Nights with players" : "Nights", n(t.nights), delta(c.nights)],
      ["Empty or test-only nights", newRule ? n(t.empty_nights) : "-", newRule ? "a game, nobody real: not in Nights" : "not split in this copy"],
      ["Players", n(t.player_visits), delta(c.player_visits)],
      ["Different phones", n(t.unique_phones), delta(c.unique_phones)],
      ["Came back", n(t.returning), t.returning_pct + "% of phones, 2+ nights"],
      ["Opt-ins", n(t.optins), delta(c.optins)],
      ["Slides shown", t.ads_counted ? n(t.ad_shows) : "-", t.ads_counted ? n(t.ad_venues) + " venues, about " + n(Math.round((t.ad_minutes || 0) / 60)) + " hours (an estimate)" : "not counted yet"]
    ];
    var fk = Object.keys(t.formats || {}).sort(function (a, b) { return t.formats[b].nights - t.formats[a].nights; });
    var sales = [];
    if (t.player_visits) sales.push("<b>" + n(t.player_visits) + " players</b> across <b>" + n(t.venues_with_nights) + " venues</b> in " + rpEsc(monthWords(d.month)) + ", " + n(t.nights) + " nights, about " + n(t.avg_per_night) + " a night.");
    if (t.unique_phones) sales.push("<b>" + n(t.unique_phones) + " different phones</b>; " + t.returning_pct + "% came back for a second night or more inside the month.");
    if (t.biggest_night) sales.push("Biggest night: <b>" + rpEsc(t.biggest_night.venue_name) + "</b>, " + n(t.biggest_night.players) + " players on " + rpEsc(nightWords(t.biggest_night.night)) + ".");
    if (fk.length) sales.push("Most run: " + fk.map(function (f) { return rpEsc(WORDS[f] || f) + " " + n(t.formats[f].nights) + " nights"; }).join(", ") + ".");
    if (t.optins) sales.push("<b>" + n(t.optins) + "</b> players opted in to hear from their venue.");
    var nc = d.not_counted || null, ncBits = [];
    var ncWords = function (x, what) { return n(x.venues) + " " + what + (x.venues === 1 ? "" : "s") + " (" + n(x.nights) + " night" + (x.nights === 1 ? "" : "s") + " with players, " + n(x.empty_nights) + " empty, " + n(x.player_visits) + " players)"; };
    if (nc && nc.test && nc.test.venues) ncBits.push(ncWords(nc.test, "test venue"));
    if (nc && nc.house && nc.house.venues) ncBits.push(ncWords(nc.house, "house venue"));
    var ncLine = newRule ? '<div class="note" id="rpNotCounted" style="margin:8px 0 0">' + (ncBits.length ? "Not counted: " + rpEsc(ncBits.join(" · ")) + "." : "Not counted: no test or house venue ran a night this month.")
      + (t.empty_nights ? " " + rpEsc(n(t.empty_nights) + " empty or test-only night" + (t.empty_nights === 1 ? "" : "s") + " at customer venues (" + n(t.empty_games) + " game" + (t.empty_games === 1 ? "" : "s") + ") left out of Nights and the average.") : "") + '</div>'
      : '<div class="note" id="rpOldRule" style="margin:8px 0 0;color:var(--gold)">This stored copy was made under the old rule: every night with a game counted, empty ones too, and house venues were in the totals. '
        + (d.can_refresh ? 'Refresh this month to count it the new way.' : 'An owner or accounts login can count it the new way with Refresh this month.') + '</div>';
    var show = H.showTest();
    var rows = (d.venues || []).filter(function (v) { return show || !v.test; });
    var trend = function (v) {
      var col = v.trend.level === "stopped" ? "var(--roll)" : v.trend.level === "down" ? "var(--gold)" : v.trend.level === "up" ? "var(--win)" : "var(--muted)";
      return '<span style="color:' + col + ';font-weight:700">' + rpEsc(v.trend.level === "steady" ? "steady" : v.trend.level) + '</span>' + (v.trend.words ? '<div class="vt">' + rpEsc(v.trend.words) + '</div>' : "");
    };
    box.innerHTML = madeLine(d) +
      '<div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">' + tiles.map(function (x) { return '<div class="scard"><div class="k">' + x[0] + '</div><div class="v">' + x[1] + '</div><div class="d">' + x[2] + '</div></div>'; }).join("") + '</div>'
      + ncLine
      + '<div class="lblk">For sales</div><div class="panel pad">' + (sales.length ? sales.map(function (s) { return '<p style="margin:0 0 8px">' + s + '</p>'; }).join("") : '<p class="note" style="margin:0">Nothing ran in this month.</p>') + '</div>'
      + '<div class="lblk">Worth a call: trending down</div><div class="panel pad">'
      + ((d.churn || []).length ? d.churn.map(function (x) { return '<p style="margin:0 0 8px"><b>' + rpEsc(x.name) + '</b> <span style="color:' + (x.level === "stopped" ? "var(--roll)" : "var(--gold)") + '">' + rpEsc(x.words) + '</span></p>'; }).join("") : '<p class="note" style="margin:0">Nobody is trending down against last month.</p>')
      + '</div>'
      + '<div class="lblk">Every venue' + (show ? ", test venues included" : "") + '</div>'
      + '<div class="panel"><div class="tscroll"><table><thead><tr><th>Venue</th><th>Nights</th><th>Players</th><th>A night</th><th>Phones</th><th>Came back</th><th>New</th><th>Opt-ins</th><th>Slides</th><th>Trend</th><th>Top team</th></tr></thead><tbody>'
      + (rows.length ? rows.map(function (v) {
          return '<tr><td><div class="vn">' + rpEsc(v.name) + (v.test ? ' <span class="vt">(test)</span>' : v.house ? ' <span class="vt">(house, not in totals)</span>' : '') + '</div><div class="vt">' + rpEsc(Object.keys(v.formats || {}).map(function (f) { return WORDS[f] || f; }).join(", ")) + '</div></td>'
            + '<td class="mono">' + n(v.nights) + (v.empty_nights ? '<div class="vt">+' + n(v.empty_nights) + ' empty</div>' : '') + '<div class="vt">was ' + n(v.last.nights) + '</div></td><td class="mono">' + n(v.player_visits) + '<div class="vt">was ' + n(v.last.player_visits) + '</div></td>'
            + '<td class="mono">' + n(v.avg_per_night) + '</td><td class="mono">' + n(v.unique_phones) + '</td><td class="mono">' + n(v.returning) + '</td><td class="mono">' + n(v.new_phones) + '</td><td class="mono">' + n(v.optins) + '</td><td class="mono">' + (v.ads ? n(v.ads.shows) : "-") + '</td>'
            + '<td>' + trend(v) + '</td><td>' + rpEsc(v.top_team || "") + '</td></tr>';
        }).join("") : '<tr><td colspan="11" class="note">No venue ran a game in this month.</td></tr>')
      + '</tbody></table></div></div>'
      + '<div class="note">A night runs 2am to 2am where the venue is' + (newRule ? ', and counts only when at least one real player was there (not a test seat, not kicked); a night with a game and nobody real is an empty night, counted on its own' : '') + '. Players are counted by phone, so one phone on two nights is one person who came back; printed cards count as players, not phones. Test players' + (newRule ? ', test venues and house venues are' : ' and test venues are') + ' left out of every total. Each venue\'s own email and report page still count every night with a game. '
      + rpEsc(d.ads_note || "") + '</div>';
    bindRemake();
  }

  function load(remake) {
    if (!H.post || !S.month) return;
    var box = $("rpBody"); if (box) box.innerHTML = '<div class="note">' + (remake ? "Working the month out across every venue&hellip;" : "Opening the stored report&hellip;") + '</div>';
    S.loading = true;
    var want = S.month;
    return H.post("/admin/month-report", remake ? { month: want, refresh: true } : { month: want }).then(function (r) {
      S.loading = false;
      if (want !== S.month) return;
      if (!r || r.error) { if (box) box.innerHTML = '<div class="note">' + rpEsc((r && r.error) || "Could not load the report.") + '</div>'; return; }
      S.data = r; render();
    });
  }

  /* ---- sign-ups by where they came from (Dean, 4 Nov 2026) ----
     "is there a way to tell how many people actually sign up through that?" The Gflam group site's
     banner links venueplay.com.au/gflam; every checkout started from it is tagged
     utm_source=gflam.com.au and counted by the billing Worker (POST /admin/signup-sources). Only
     the Worker's numbers are shown: if it does not answer, this says so and shows no number. */
  var GFLAM = "gflam.com.au";
  function sourcesHtml(r) {
    var g = null;
    (r.sources || []).forEach(function (x) { if (x.source === GFLAM) g = x; });
    var su = g ? g.signed_up : { month: 0, all: 0 }, st = g ? g.started : { month: 0, all: 0 };
    var when = function (t) { try { return new Date(t).toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane", day: "numeric", month: "short" }); } catch (e) { return ""; } };
    var others = (r.sources || []).filter(function (x) { return x.source !== GFLAM; });
    return '<p style="margin:0 0 8px" id="rpGflamLine">Signed up from gflam.com.au: <b>' + n(su.month) + '</b> this month, <b>' + n(su.all) + '</b> all time.</p>'
      + '<p class="note" style="margin:0 0 8px">Started the sign-up form from there: ' + n(st.month) + ' this month, ' + n(st.all) + ' all time. "Signed up" means the card went in.</p>'
      + (g && g.recent.length ? '<p class="note" style="margin:0 0 8px">Latest: ' + g.recent.slice(0, 5).map(function (x) { return rpEsc(x.venue) + " (" + rpEsc(when(x.at)) + (x.signed_up ? ", signed up" : ", not finished") + ")"; }).join("; ") + '.</p>' : "")
      + (others.length ? '<p class="note" style="margin:0 0 8px">Other tagged links: ' + others.map(function (x) { return rpEsc(x.source === "none" ? "untagged" : x.source) + " " + n(x.signed_up.all) + " signed up"; }).join(", ") + '.</p>' : "")
      + '<p class="note" style="margin:0">Counted from the day this tagging went live; sign-ups before that have no source and are not in these numbers. Banner clicks are not counted here: they are in Google Analytics under the source gflam.com.au. Test venues are left out.</p>';
  }
  function loadSources() {
    var box = $("rpSources"); if (!box || !H.post) return;
    return H.post("/admin/signup-sources", {}).then(function (r) {
      if (!r || r.error) { box.innerHTML = '<div class="note" style="margin:0">' + rpEsc((r && r.error) || "Could not count sign-ups just now.") + ' No number is shown rather than a wrong one.</div>'; return; }
      box.innerHTML = sourcesHtml(r);
    });
  }

  /* ---- what venues play (Dean, Nov 2026, INBOX 104a) ----
     The same tally as the internal email to Dean on the 1st, any day: POST /admin/month-report
     { action: "games" }, owner only, reads only and never sends. "New" is answered in the month
     picked. The "Something else" words are the venue's own typing, so every one is escaped.
     Round 3: several entries each, the ones that are not our games listed again, and the CSV to download. */
  var GAMES = [["trivia", "Trivia"], ["musical", "Musical bingo"], ["bingo", "Bingo"], ["raffles", "Raffles"], ["members", "Members draws"]];
  function gamesHtml(r) {
    if (!r || r.error) return '<div class="note" style="margin:0">' + rpEsc((r && r.error) || "Could not count the answers just now.") + '</div>';
    if (r.waiting) return '<p class="note" style="margin:0" id="rpGamesWaiting">' + rpEsc(r.note) + '</p>';
    var t = r.tally || {}, g = t.games || {};
    var mname = rpEsc(monthWords(r.month).split(" ")[0]);
    /* Round 4 (Dean): every count says which it is. Running total is every venue that has ever told us; new is answered in the month picked. */
    var sub = function (x) { return '<div class="vt">' + n(x) + ' new</div>'; };
    var both = function (x) { return '<li>' + rpEsc(x.text) + ': running total ' + n(x.count) + ', new in ' + mname + ' ' + n(x.count_month) + '</li>'; };
    var h = '<p style="margin:0 0 4px" id="rpGamesLine"><b>Running total:</b> ' + n(t.answered) + ' of ' + n(t.venues) + ' active venues have told us which games they play.</p>'
      + '<p style="margin:0 0 8px" id="rpGamesNewLine"><b>New in ' + mname + ':</b> ' + n(t.answered_month) + ' answered in ' + rpEsc(monthWords(r.month)) + '.</p>'
      + '<div class="tscroll"><table><thead><tr><th>Game</th><th>Running total</th><th>New in ' + mname + '</th><th>Set up (running total)</th></tr></thead><tbody>'
      + GAMES.map(function (x) { var c = g[x[0]] || {}; return '<tr><td>' + rpEsc(x[1]) + '</td><td class="mono">' + n(c.plays) + '</td><td class="mono">' + n(c.new_month) + '</td><td class="mono">' + n(c.set_up) + '</td></tr>'; }).join("")
      + '</tbody></table></div>';
    if ((t.states || []).length) {
      h += '<div class="note" style="margin:12px 0 4px"><b>State by state</b>: each number is the running total, underneath it new in ' + mname + '.</div><div class="tscroll"><table><thead><tr><th>State</th><th>Answered</th>'
        + GAMES.map(function (x) { return '<th>' + rpEsc(x[1]) + '</th>'; }).join("") + '</tr></thead><tbody>'
        + t.states.map(function (st) { return '<tr><td>' + rpEsc(st.name) + '</td><td class="mono">' + n(st.answered) + ' of ' + n(st.venues) + sub(st.answered_month) + '</td>'
          + GAMES.map(function (x) { return '<td class="mono">' + n((st.games || {})[x[0]]) + sub((st.games_month || {})[x[0]]) + '</td>'; }).join("") + '</tr>'; }).join("")
        + '</tbody></table></div>';
    }
    var o = t.other || [];
    h += '<div class="note" style="margin:12px 0 4px"><b>Something else they run</b></div>'
      + (o.length ? '<ul style="margin:0 0 8px;padding-left:20px">' + o.map(both).join("") + '</ul>' : '<p class="note" style="margin:0 0 8px">Nobody has written anything else yet.</p>')
      + '<div class="note" style="margin:12px 0 4px"><b>Games we don\'t run yet</b></div>'
      + ((t.not_ours || []).length ? '<ul style="margin:0 0 8px;padding-left:20px" id="rpGamesNotOurs">' + t.not_ours.map(both).join("") + '</ul>' : '<p class="note" style="margin:0 0 8px">None so far.</p>')
      /* The Worker's own CSV (vprGamesCsv), the same file that goes with the email on the 1st. A byte order mark so Excel reads it as UTF-8. */
      + (r.csv ? '<p style="margin:0 0 8px"><a id="rpGamesCsv" download="' + rpEsc(r.csv_name || "what-venues-play.csv") + '" href="data:text/csv;charset=utf-8,' + rpEsc(encodeURIComponent("\ufeff" + r.csv)) + '">Download as a spreadsheet</a></p>' : "")
      + '<p class="note" style="margin:0">From the answers in the setup wizard, as they stand now. Test venues and venues that are not active are left out. The same numbers go to Dean in an internal email on the 1st.</p>';
    return h;
  }
  function loadGames() {
    var box = $("rpGames"); if (!box || !H.post) return;
    var want = S.month;
    return H.post("/admin/month-report", { action: "games", month: want }).then(function (r) {
      if (want !== S.month) return;
      box.innerHTML = gamesHtml(r);
    });
  }

  /* ---- how venues rate us (Dean, 5 Nov 2026; migration 161) ----
     Every receipt asks "Let us know how we're going" (Loving it, Good, Not quite) and the /rate/ page
     keeps the answer through POST /venue-rating. This lists EVERY answer, newest first, with the venue,
     the receipt, the face, the comment and when. READ-ONLY: nothing here changes an answer. Any HQ login
     reads it (POST /admin/venue-ratings): owner, accounts and staff alike (Dean, 17 Dec 2026: "All HQ staff can
     see it"). A "Not quite" opened a help desk ticket; its number links there. Venues never see these.
     WHO GETS AN EMAIL (Dean, 17 Dec 2026: "I want to select alerts"): a tick per HQ login, off until ticked
     (POST /admin/venue-rating-alerts; migration 268). Each login ticks itself; an owner can tick anyone. A ticked
     login is emailed every new or changed answer, subject "venueplay <venue name> feedback". */
  var FACES = { 3: "&#x1F604; Loving it", 2: "&#x1F642; Good", 1: "&#x1F610; Not quite" };
  function whenWords(t) {
    try { return new Date(t).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; }
  }
  function ratingsHtml(r) {
    if (!r || r.error) return '<div class="note" style="margin:0;padding:14px 18px">' + rpEsc((r && r.error) || "Could not read the answers just now.") + ' Nothing is shown rather than a wrong list.</div>';
    if (r.not_ready) return '<div class="note" style="margin:0;padding:14px 18px">Run migration 161 first. Until then the receipt page sends answers to support@ by email.</div>';
    var rows = r.rows || [];
    if (!rows.length) return '<div class="note" style="margin:0;padding:14px 18px">No answers yet.</div>';
    var tally = { 3: 0, 2: 0, 1: 0 };
    rows.forEach(function (x) { if (tally[x.rating] != null) tally[x.rating]++; });
    return '<div class="note" style="margin:0;padding:14px 18px" id="rpRatingsSum">' + n(rows.length) + ' answers: ' + n(tally[3]) + ' Loving it, ' + n(tally[2]) + ' Good, ' + n(tally[1]) + ' Not quite. One per receipt; a changed answer replaces the first.</div>'
      + '<div class="tscroll"><table><thead><tr><th>When</th><th>Venue</th><th>Receipt</th><th>Face</th><th>Comment</th><th>Ticket</th></tr></thead><tbody>'
      + rows.map(function (x) {
          return '<tr data-rating="' + rpEsc(x.id) + '"><td class="mono">' + rpEsc(whenWords(x.updated_at || x.created_at))
            + (x.answers > 1 ? '<div class="vt">changed, first ' + rpEsc(whenWords(x.created_at)) + '</div>' : '') + '</td>'
            + '<td><div class="vn">' + rpEsc(x.venue_name || "Account not found") + '</div></td>'
            + '<td class="mono">' + rpEsc(x.invoice_number || x.invoice_id) + '</td>'
            + '<td>' + (FACES[x.rating] || rpEsc(x.word)) + '</td>'
            + '<td style="white-space:pre-wrap;max-width:420px">' + (x.comment ? rpEsc(x.comment) : '<span class="vt">no comment</span>') + '</td>'
            + '<td>' + (x.ticket_no ? '<a href="#help-' + rpEsc(x.ticket_no) + '">#' + rpEsc(x.ticket_no) + '</a>' : '') + '</td></tr>';
        }).join("")
      + '</tbody></table></div>';
  }
  function alertsHtml(r) {
    if (!r || r.error) return '<div class="note" style="margin:0">' + rpEsc((r && r.error) || "Could not read who gets the emails just now.") + '</div>';
    var team = r.team || [];
    var head = '<div class="note" style="margin:0 0 8px"><b>Who gets an email when a venue answers.</b> Subject: venueplay &lt;venue name&gt; feedback. '
      + 'It goes to the ticked logins only, at their sign-in email. Tick yourself' + (r.can_all ? '; as an owner you can tick anyone.' : '.') + '</div>';
    if (!r.ready) head += '<div class="note" style="margin:0 0 8px">Run migration ' + rpEsc(r.mig || 268) + ' first. Until then nobody is emailed and a tick changes nothing.</div>';
    return head + team.map(function (a) {
      var mine = a.id === r.me, can = r.ready && (r.can_all || mine);
      return '<label style="display:block;margin:4px 0"><input type="checkbox" data-alert-id="' + rpEsc(a.id) + '"' + (a.on ? " checked" : "") + (can ? "" : " disabled") + '> '
        + rpEsc(a.label) + (a.role ? ' <span class="vt">' + rpEsc(a.role) + '</span>' : '') + (mine ? ' <span class="vt">(you)</span>' : '') + '</label>';
    }).join("");
  }
  function loadAlerts() {
    var box = $("rpRatingAlerts"); if (!box || !H.post) return;
    if (!box.getAttribute("data-wired")) {
      box.setAttribute("data-wired", "1");
      box.addEventListener("change", function (e) {
        var t = e.target, id = t && t.getAttribute ? t.getAttribute("data-alert-id") : null;
        if (!id) return;
        t.disabled = true;
        H.post("/admin/venue-rating-alerts", { action: "set", id: id, on: !!t.checked }).then(function (r) {
          if (r && r.team) box.innerHTML = alertsHtml(r);
          else { t.checked = !t.checked; t.disabled = false; box.insertAdjacentHTML("beforeend", '<div class="note" style="margin:6px 0 0">' + rpEsc((r && r.error) || "Not saved. Try again.") + '</div>'); }
        });
      });
    }
    return H.post("/admin/venue-rating-alerts", {}).then(function (r) { box.innerHTML = alertsHtml(r); });
  }
  function loadRatings() {
    loadAlerts();
    var box = $("rpRatings"); if (!box || !H.post) return;
    if (!box.getAttribute("data-clicks")) {
      box.setAttribute("data-clicks", "1");
      /* The ticket link opens its ticket straight away, HQ > Feedback's way (review 936): a plain link to the
         "#help-1042" already in the bar fires no hashchange, so a second tap would do nothing. */
      box.addEventListener("click", function (e) {
        var a = e.target && e.target.closest ? e.target.closest('a[href^="#help-"]') : null, hd = root.VPHelpdesk;
        if (!a || !hd || typeof hd.openHash !== "function") return;
        e.preventDefault();
        var href = a.getAttribute("href");
        try { root.history.pushState(null, "", href); } catch (x) {}
        hd.openHash(href);
      });
    }
    return H.post("/admin/venue-ratings", {}).then(function (r) { box.innerHTML = ratingsHtml(r); });
  }

  /* ---- the news ---- */
  function newsForm(n0) {
    var items = (n0 && n0.items) || [];
    var slot = function (i) {
      var it = items[i] || {};
      return '<div style="margin:0 0 14px"><div class="note" style="margin:0 0 4px">Item ' + (i + 1) + (i ? " (optional)" : "") + '</div>'
        + '<input type="text" data-rpn="title" data-i="' + i + '" maxlength="80" placeholder="Heading, e.g. Custom bingo patterns are here" value="' + rpEsc(it.title || "") + '" style="width:100%;margin:0 0 6px">'
        + '<textarea data-rpn="text" data-i="' + i + '" maxlength="400" rows="2" placeholder="One or two short sentences" style="width:100%;margin:0 0 6px">' + rpEsc(it.text || "") + '</textarea>'
        + '<input type="text" data-rpn="link" data-i="' + i + '" maxlength="200" placeholder="Link (optional), venueplay.com.au only" value="' + rpEsc(it.link || "") + '" style="width:100%"></div>';
    };
    var can = H.isOwner();
    $("rpNews").innerHTML =
      '<p class="note" style="margin:0 0 12px">Goes under each venue\'s own numbers in the one email they get on the 1st, for <b>' + rpEsc(monthWords(S.month)) + '</b>. New features, a tip, dates coming up. Short is read; four items at most. No long dashes, never Gflam, links only to venueplay.com.au.</p>'
      + (n0 && n0.missing ? '<p class="note" style="color:var(--gold);margin:0 0 12px">' + rpEsc(n0.note) + '</p>' : '')
      + [0, 1, 2, 3].map(slot).join("")
      + '<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin:0 0 12px"><input type="checkbox" id="rpReady"' + (n0 && n0.ready ? " checked" : "") + (can ? "" : " disabled") + '> Ready to go out with the ' + rpEsc(monthWords(S.month)) + ' reports</label>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pink" id="rpSave"' + (can ? "" : " disabled") + '>Save</button><button class="btn ghost" id="rpPreview">Preview the email</button></div>'
      + '<div class="note" id="rpNewsMsg">' + (n0 && n0.updated_at ? "Last saved by " + rpEsc(n0.updated_by || "HQ") + "." : "") + (can ? "" : " Only an owner or accounts login can change this.") + '</div>'
      + '<iframe id="rpFrame" sandbox="" title="Email preview" style="display:none;width:100%;max-width:640px;height:900px;border:1px solid var(--line);border-radius:12px;background:#f4f4f7;margin-top:12px"></iframe>';
    $("rpSave").addEventListener("click", function () { saveNews(); });
    $("rpPreview").addEventListener("click", function () { previewNews(); });
  }
  function typed() {
    var items = [0, 1, 2, 3].map(function () { return {}; });
    Array.prototype.forEach.call(doc.querySelectorAll("[data-rpn]"), function (el) { items[+el.getAttribute("data-i")][el.getAttribute("data-rpn")] = el.value; });
    return items.filter(function (it) { return (it.title || "").trim() || (it.text || "").trim() || (it.link || "").trim(); });
  }
  function loadNews() {
    if (!H.post || !$("rpNews")) return;
    var want = S.month;
    return H.post("/admin/month-news", { action: "get", month: want }).then(function (r) {
      if (want !== S.month) return;
      if (!r || r.error) { $("rpNews").innerHTML = '<div class="note" style="margin:0">' + rpEsc((r && r.error) || "Could not load the news.") + '</div>'; return; }
      S.news = r; newsForm(r);
    });
  }
  function saveNews() {
    var msg = $("rpNewsMsg"); msg.textContent = "Saving…";
    return H.post("/admin/month-news", { action: "save", month: S.month, items: typed(), ready: $("rpReady").checked }).then(function (r) {
      msg.textContent = (!r || r.error) ? ("Not saved. " + ((r && r.error) || "")) : ("Saved" + (r.ready ? ", ready to go out." : ", not marked ready yet."));
    });
  }
  function previewNews() {
    var msg = $("rpNewsMsg"); msg.textContent = "Building the preview…";
    return H.post("/admin/month-news", { action: "preview", month: S.month, items: typed() }).then(function (r) {
      if (!r || r.error) { msg.textContent = (r && r.error) || "Could not build the preview."; return; }
      msg.textContent = "Preview: " + r.subject + " (" + r.venue_name + "'s real month, with the words above).";
      var f = $("rpFrame"); f.style.display = "block"; f.srcdoc = r.html;
    });
  }

  var api = {
    init: function (h) { H.post = h.post; if (h.isOwner) H.isOwner = h.isOwner; if (h.showTest) H.showTest = h.showTest; return api; },
    open: function () { shell(); if (!S.data && !S.loading) { load(); loadNews(); loadSources(); loadGames(); } },
    sourcesHtml: function (r) { return sourcesHtml(r); },
    gamesHtml: function (r) { return gamesHtml(r); },
    ratingsHtml: function (r) { return ratingsHtml(r); },
    alertsHtml: function (r) { return alertsHtml(r); },
    repaint: function () { render(); }
  };
  /* Jobs row 237: the receipt survey list is asked for fresh each time Reports opens (the month report is kept once loaded). */
  var openReports = api.open;
  api.open = function () { openReports(); loadRatings(); };
  root.VPReports = api;
})(window);
