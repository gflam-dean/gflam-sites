/* ============================================================================
   HQ > REPORTING > INSIGHTS (Jobs row 457, smallest useful version, 28 Nov 2026; spec reports/hq-insights-spec-26nov.md).
   Loaded by app/hq.html with one line; started by VPInsightsHQ.init({ post }) with hq.html's own workerPost, so this file
   has no login of its own.

   One week at a time, from POST /admin/insights (the Worker's vpaHandleInsights, HQ only: any signed-in Gflam admin; a
   venue login or no login is refused there with 403 or 401). Nationwide: nine plain numbers (venues with players,
   nights with players, empty or test-only nights (row 949), games, players, games by type, new sign-ups, venues that closed, the three ratings). Pick a venue: the same
   numbers for that venue, and its last 8 weeks, a line each, with one trend line.
   Row 457 step 2 (30 Nov 2026): pick a State (from the venue's au_state; "State not set" when it has none) for the same
   tiles for that state, and under the country and each state a Top 5 venues this week and a Quietest 5 list (activity
   counts only). The Worker sends every state in one answer, so picking a state asks nothing new.

   COUNTS ONLY. The Worker never reads a player row (players are counted by the database), so nothing here can show a
   name, a mobile or an email. No money: that is the Billing tab. Every venue name goes in with textContent.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  var H = { post: null };
  var S = { week: "", venue: "", state: null, opened: false, seq: 0, venues: [], filled: false, last: null };
  var STATES = ["QLD", "NSW", "VIC", "WA", "SA", "TAS", "NT", "ACT", "NZ", ""];
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  /* ---- pure: no page, no network (tools/test-hq-insights.js runs these) ---- */
  /* The day in Brisbane, "YYYY-MM-DD", for a time in ms. Brisbane is UTC+10 all year. */
  function brisDay(ms) { return new Date(ms + 10 * 3600 * 1000).toISOString().slice(0, 10); }
  function addDays(day, n) { return new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) + n * 86400000).toISOString().slice(0, 10); }
  function monday(day) { var dow = (new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))).getUTCDay() + 6) % 7; return addDays(day, -dow); }
  function dayWords(day) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || "")); return m ? (+m[3]) + " " + MON[+m[2] - 1] + " " + m[1] : ""; }
  /* The last n weeks, newest first, as [Monday, words]. */
  function weeksBack(ms, n) {
    var m = monday(brisDay(ms)), out = [];
    for (var i = 0; i < n; i++) { var d = addDays(m, -7 * i); out.push([d, (i === 0 ? "This week, from " : "Week of ") + dayWords(d)]); }
    return out;
  }
  /* What the Worker is asked for: only a real Monday-shaped day and a venue id. */
  function requestFor(st) {
    var b = {};
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(st.week || ""))) b.week = st.week;
    if (/^[0-9a-fA-F-]{36}$/.test(String(st.venue || ""))) b.venue_id = st.venue;
    return b;
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  /* The tiles, as plain strings. t is a total (nationwide) or one venue's week. */
  function tiles(t, nationwide) {
    t = t || {}; var fb = t.feedback || {}, out = [];
    /* Row 949 (HQ numbers audit, MUST 3): a night needs a real player. A solo test or an empty room is its own tile, never a
       night or a venue that ran a game (November had 9 of 21 such sessions). */
    if (nationwide) out.push({ key: "venues", label: "Venues with players", value: String(t.venues_active || 0) });
    out.push({ key: "nights", label: "Nights with players", value: String(t.nights || 0) });
    out.push({ key: "empty", label: "Empty or test-only nights", value: String(t.empty_nights || 0) });
    out.push({ key: "games", label: "Games played", value: String(t.games || 0) });
    out.push({ key: "players", label: "Player visits", value: String(t.players || 0) });
    var bg = (t.by_game || []).map(function (g) { return g.game + " " + g.count; }).join(" · ");
    out.push({ key: "bygame", label: "Games by type", value: bg || "None" });
    if (nationwide) {
      out.push({ key: "signups", label: "New sign-ups", value: String(t.signups || 0) });
      out.push({ key: "cancelled", label: "Venues that closed", value: String(t.cancelled || 0) });
    }
    out.push({ key: "feedback", label: "Player ratings", value: "Loved it " + (fb.loved || 0) + " · Good " + (fb.good || 0) + " · Not for me " + (fb.not_for_me || 0) });
    return out;
  }
  function stateWords(code) { return code ? code : "State not set"; }
  /* What the pick means: "" the country, "state:QLD" a state ("state:" = not set), else a venue id. */
  function pickOf(value) {
    var v = String(value || "");
    if (v.indexOf("state:") === 0) { var c = v.slice(6); return { state: STATES.indexOf(c) >= 0 ? c : null, venue: "" }; }
    return { state: null, venue: v };
  }
  /* Top 5 or Quietest 5 as plain lines. rows from the Worker (already in order). The number is player VISITS, the same
     count as the Player visits tile (review 457 S1). same: names that appear more than once on the screen; those lines
     carry the end of the venue's id, "(#3f2a)", so two "Royal Hotel" are told apart (review 457 S5). */
  function idTail(id) { var s = String(id || "").replace(/[^0-9a-zA-Z]/g, ""); return s ? " (#" + s.slice(-4) + ")" : ""; }
  function sameNames(lists) {
    var seen = {}, same = {};
    lists.forEach(function (rows) { (rows || []).forEach(function (r) { var n = String(r.name || "(no name)"); if (seen[n] && seen[n] !== String(r.id)) same[n] = true; seen[n] = String(r.id); }); });
    return same;
  }
  function rankLines(rows, showState, same) {
    return (rows || []).map(function (r, i) {
      var n = String(r.name || "(no name)");
      return (i + 1) + ". " + n + (same && same[n] ? idTail(r.id) : "") + (showState && r.state ? " (" + r.state + ")" : "") + ": "
        + plural(r.players || 0, "player visit", "player visits") + " · " + plural(r.nights || 0, "night", "nights") + " · " + plural(r.games || 0, "game", "games");
    });
  }
  /* The words when a list is empty. where = "the country" or a state's words; ran = venues with a night with players. */
  function rankEmpty(kind, ran, where) {
    if (!ran) return "No venue in " + where + " ran a night with players this week.";
    return kind === "top" ? "" : "No other venue to list: every venue that ran a night is in Top 5, or signed up this week.";
  }
  /* One line of the 8 weeks, and its bar as a share of the busiest week (0 to 100). */
  function weekLine(w, most) {
    w = w || {};
    return { when: "Week of " + dayWords(w.week),
      words: plural(w.nights || 0, "night", "nights") + " · " + plural(w.games || 0, "game", "games") + " · " + plural(w.players || 0, "player", "players")
        + (w.empty_nights ? " · " + plural(w.empty_nights, "empty night", "empty nights") : ""),
      bar: most > 0 ? Math.round(100 * (w.players || 0) / most) : 0 };
  }

  /* ---- the page ---- */
  function $(id) { return doc.getElementById(id); }
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function shell() {
    var pane = $("paneInsights"); if (!pane || pane.getAttribute("data-built")) return;
    pane.setAttribute("data-built", "1");
    var wk = weeksBack(Date.now(), 12); S.week = wk[0][0];
    var weeks = wk.map(function (w, i) { return '<option value="' + w[0] + '"' + (i === 0 ? " selected" : "") + ">" + w[1] + "</option>"; }).join("");
    /* Static markup only: no venue name goes through this innerHTML. */
    pane.innerHTML =
      '<style>'
      + '#paneInsights{max-width:100%;overflow-x:hidden}'
      + '#inFilters{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}'
      + '#inFilters select,#inFilters button{min-height:44px;flex:1 1 160px;max-width:100%;box-sizing:border-box}'
      + '#inFilters button{flex:0 0 auto}'
      + '#inTiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}'
      + '@media (min-width:760px){#inTiles{grid-template-columns:repeat(4,minmax(0,1fr))}}'
      + '.intile{padding:14px;min-width:0}'
      + '.intile .inlabel{font-size:12.5px;color:var(--muted)}'
      + '.intile .invalue{font-size:26px;font-weight:800;color:var(--white);margin-top:4px;overflow-wrap:anywhere;line-height:1.2}'
      + '.intile.wide{grid-column:1/-1}'
      + '.intile.wide .invalue{font-size:16px;font-weight:700}'
      + '#inVenue{margin-top:14px}'
      + '.inweek{padding:10px 0;border-top:1px solid rgba(255,255,255,.08);min-width:0}'
      + '.inweek .inwhen{font-weight:700;font-size:13px}'
      + '.inweek .inwords{font-size:13px;color:var(--muted);overflow-wrap:anywhere}'
      + '.inweek .inbar{height:8px;border-radius:4px;background:var(--gold);margin-top:6px;max-width:100%}'
      + '.intrend{font-weight:700;margin:0 0 6px}'
      + '#inRank{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;margin-top:12px}'
      + '@media (min-width:760px){#inRank{grid-template-columns:repeat(2,minmax(0,1fr))}}'
      + '#inRank .lblk{margin-top:0}'
      + '.inrankline{padding:8px 0;border-top:1px solid rgba(255,255,255,.08);font-size:13.5px;overflow-wrap:anywhere;min-width:0}'
      + '</style>'
      + '<div class="lblk" style="margin-top:0">Insights: one week at a time, the whole country, one state or one venue</div>'
      + '<div id="inFilters">'
      + '<select id="inWeek" aria-label="Week">' + weeks + '</select>'
      + '<select id="inVenuePick" aria-label="Venue"><option value="">The whole country</option></select>'
      + '<button class="mini" id="inRefresh" type="button">Refresh</button>'
      + '</div>'
      + '<div id="inStatus" class="note" style="margin:0 0 10px">Reading&hellip;</div>'
      + '<div id="inTiles"></div>'
      + '<p class="note" id="inNightNote" style="margin:8px 0 0">A night = a venue with at least one game and at least one real player; times up to 2 am count to the night before.</p>'
      + '<div id="inRank"></div>'
      + '<div id="inVenue"></div>'
      + '<p class="note">Counts only: no player names, mobiles or emails are read for this page. Test venues, house venues and try-it demos are left out of '
      + 'the country numbers. A night is a venue and a night with at least one game and at least one real player (not a test seat, not '
      + 'kicked out); a night with a game and nobody real is counted under Empty or test-only nights, and its games are not in Games '
      + 'played. Top 5 and Quietest 5 list only venues that ran a night with players this week, by player visits, then nights, then name; Quietest 5 leaves out a venue that signed up this week. A venue\'s state is the one its postcode set. A 1 am finish counts as the night before. Player visits count a player once per session, so someone at two sessions on one night counts twice (as Monthly reports do). Venues never '
      + 'see this page. Money is on the Billing tab, not here.</p>';
    $("inWeek").addEventListener("change", function () { S.week = this.value; load(); });
    var pick = $("inVenuePick");
    /* "State not set" joins the pick only when the Worker sends that row, i.e. a real venue has no state (review 457 S2). */
    STATES.forEach(function (c) { if (!c) return; var o = doc.createElement("option"); o.value = "state:" + c; o.textContent = "State: " + stateWords(c); pick.appendChild(o); });
    pick.addEventListener("change", function () {
      var p = pickOf(this.value); S.venue = p.venue; S.state = p.state;
      if (!p.venue && S.last && !S.last.venue) { paint(S.last); return; }   // a state or the country: the answer already holds it
      load();
    });
    $("inRefresh").addEventListener("click", load);
  }
  function fillVenues(list) {
    var sel = $("inVenuePick"); if (!sel || S.filled || !list || !list.length) return;
    S.filled = true;
    list.forEach(function (v) {
      var o = doc.createElement("option"); o.value = String(v.id);
      o.textContent = String(v.name || "(no name)") + (v.state ? " (" + v.state + ")" : ""); sel.appendChild(o);
    });
    sel.value = S.venue || (S.state !== null ? "state:" + S.state : "");
  }
  /* Adds "State not set" to the pick, after the states and before the venues, the first time an answer has that row. */
  function noStateOption(states) {
    var sel = $("inVenuePick"); if (!sel || S.noState || !Array.isArray(states)) return;
    if (!states.some(function (x) { return x && x.state === ""; })) return;
    S.noState = true;
    var o = doc.createElement("option"); o.value = "state:"; o.textContent = stateWords("");
    /* A real select's options is a collection, not an Array: no .filter of its own. */
    var after = Array.prototype.filter.call(sel.options, function (x) { return x.value !== "" && String(x.value).indexOf("state:") !== 0; })[0];
    if (after) sel.insertBefore(o, after); else sel.appendChild(o);
    if (S.state === "" && !S.venue) sel.value = "state:";
  }
  function paintRank(box, total, where, showState) {
    box.textContent = "";
    var same = sameNames([total.top, total.quiet]);
    [["top", "Top 5 venues this week", total.top], ["quiet", "Quietest 5", total.quiet]].forEach(function (k) {
      var p = el("div", "panel pad"); p.setAttribute("data-inrank", k[0]);
      p.appendChild(el("div", "lblk", k[1]));
      var lines = rankLines(k[2], showState, same);
      if (!lines.length) { var w = rankEmpty(k[0], total.ran || 0, where); if (w) p.appendChild(el("p", "note", w)); }
      lines.forEach(function (l) { p.appendChild(el("div", "inrankline", l)); });
      box.appendChild(p);
    });
  }
  function paintTiles(list) {
    var box = $("inTiles"); box.textContent = "";
    list.forEach(function (t) {
      var c = el("div", "panel intile" + (t.key === "bygame" || t.key === "feedback" ? " wide" : ""));
      c.setAttribute("data-intile", t.key);
      c.appendChild(el("div", "inlabel", t.label)); c.appendChild(el("div", "invalue", t.value));
      box.appendChild(c);
    });
  }
  function paint(r) {
    fillVenues(r.venues || []); noStateOption(r.states);
    var st = $("inStatus"), v = r.venue;
    var wk = r.week || {};
    st.textContent = (v ? String(v.name || "A venue") + (v.state ? " (" + v.state + ")" : "") : "The whole country") + ", " + dayWords(wk.from) + " to " + dayWords(wk.to)
      + (v && r.too_big ? ". The country total is too big to count this week; this venue's numbers are complete." : "");
    var vb = $("inVenue"); vb.textContent = "";
    var rb = $("inRank"); rb.textContent = "";
    S.last = v ? null : r;   // only a country answer holds every state; a venue's answer is reread for a state
    if (!v) {
      if (S.state !== null) {
        var row = (r.states || []).filter(function (x) { return x.state === S.state; })[0];
        var sw = S.state ? S.state : "Venues with no state set";
        /* Review 457 M1: an older Worker sends no states at all. Say so, never "no numbers" (the country has them). */
        var why = !Array.isArray(r.states) && !r.too_big ? "State numbers are being updated. Reload in a few minutes."
          : S.state === "" ? "Every venue has a state set." : "No numbers for this state this week.";
        if (!row) { $("inTiles").textContent = ""; st.textContent = sw + ", " + dayWords(wk.from) + " to " + dayWords(wk.to) + ". " + why; return; }
        st.textContent = sw + ", " + dayWords(wk.from) + " to " + dayWords(wk.to);
        paintTiles(tiles(row, true)); paintRank(rb, row, S.state ? S.state : "State not set", false); return;
      }
      paintTiles(tiles(r.total, true));
      /* Review 457 M1: only a Worker that sends the lists gets them drawn; an older one would read as "no venue ran a night". */
      if (Array.isArray((r.total || {}).top)) paintRank(rb, r.total, "the country", true);
      return;
    }
    var weeks = v.weeks || [], last = weeks[weeks.length - 1] || {};
    paintTiles(tiles(last, false));
    var p = el("div", "panel pad"); vb.appendChild(p);
    p.appendChild(el("div", "lblk", "The last " + weeks.length + " weeks at " + String(v.name || "this venue")));
    p.appendChild(el("p", "intrend", String(v.trend || "")));
    if (v.test) p.appendChild(el("p", "note", "This is a test venue: it is not in the country numbers."));
    else if (v.house) p.appendChild(el("p", "note", "This is a house venue (ours): it is not in the country numbers."));
    var most = 0; weeks.forEach(function (w) { if ((w.players || 0) > most) most = w.players; });
    weeks.slice().reverse().forEach(function (w) {
      var line = weekLine(w, most), row = el("div", "inweek"); row.setAttribute("data-inweek", w.week);
      row.appendChild(el("div", "inwhen", line.when)); row.appendChild(el("div", "inwords", line.words));
      var bar = el("div", "inbar"); bar.style.width = line.bar + "%"; row.appendChild(bar);
      p.appendChild(row);
    });
  }
  function say(words) { $("inTiles").textContent = ""; $("inVenue").textContent = ""; $("inStatus").textContent = words; }
  /* Row 457 step 2: an error also clears the lists and forgets the last answer, so a state is never painted from it. */
  function sayErr(words) { S.last = null; $("inRank").textContent = ""; say(words); }
  function load() {
    if (!H.post) return;
    var my = ++S.seq;   // a slower answer for an older pick never paints over a newer one
    $("inStatus").textContent = "Reading…";
    H.post("/admin/insights", requestFor(S)).then(function (r) {
      if (my !== S.seq) return;
      if (!r || r.error) { if (r && r.too_big) fillVenues(r.venues || []); sayErr((r && r.error) || "Could not load the numbers. Please try again."); return; }
      paint(r);
    }, function () { if (my === S.seq) sayErr("Could not load the numbers. Please try again."); });
  }
  root.VPInsightsHQ = {
    init: function (h) { H.post = h.post; return root.VPInsightsHQ; },
    open: function () { shell(); if (!S.opened) { S.opened = true; load(); } },
    brisDay: brisDay, monday: monday, weeksBack: weeksBack, requestFor: requestFor, tiles: tiles, weekLine: weekLine, dayWords: dayWords,
    pickOf: pickOf, rankLines: rankLines, rankEmpty: rankEmpty, sameNames: sameNames,
    _state: S
  };
})(window);
