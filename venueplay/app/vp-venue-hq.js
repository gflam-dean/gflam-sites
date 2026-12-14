/* ============================================================================
   HQ > ONE VENUE PAGE (INBOX 244 + 298, Dean 11 and 12 Nov 2026; Jobs row 335). First built on feature/hq-one-venue-sun29,
   ported onto main 11 Dec 2026 (fix/hq-one-venue-port-11dec): it sits under the Venues / Reporting / Support / Sales menu
   and has no tab of its own.
   Loaded by app/hq.html with one line; started by VPVenuePage.init({...}) with hq.html's own sign-in and its own
   answers (status badge, screen badge, billing words, format names, View as), so nothing here is a second copy of them.

   One page per venue, prospect or paying, opened by tapping its name in HQ > Venues or hq.html#venue=<id>,
   with a Back button. Everything HQ needs about that venue in one place, with links to the screens that already exist:
     account and plan, billing summary, nights and players, games used, player feedback (counts and every "Not for me"),
     help desk tickets, the prospect journey (from journey tracking), people (contact, account manager, logins), settings,
     and a place kept for the ACCOUNT HISTORY timeline (INBOX 244: sign-ins, who cancelled and how, games, emails, billing,
     each row naming the team member). The timeline is a later job (audit 11 Dec, row 13); its block says so until then.
   READ ONLY. The only controls are the ones HQ already has in a venue's Details (View as, the help desk rows, Show logins,
   the account manager choice), each drawn by its own file with its own Worker checks, and links to other HQ screens.
   Nothing of this file's own writes.
   WHO: any HQ admin opens it (hq.html sends everyone else away). Billing, nights and logins come from Worker routes
   that answer owner and accounts only; a staff login is told so in that section, and is never sent the request.
   TIMES: the venue's own time, with Brisbane time in brackets when the two differ (Dean, 12 Nov answer 3).
   PHONE: every section is a collapsible block. On a phone (860px or less) they open collapsed, so Dean taps straight
   to the part he wants (answer 6); on a laptop they open. ========================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  var H = null;                    // hq.html's helpers, from init
  var S = { id: null, back: "venues", seq: 0 };
  var BNE = "Australia/Brisbane";
  var GAME_ORDER = ["trivia", "musical", "bingo", "raffle", "members"];   // Dean 2 Nov: trivia first, bingo after musical bingo
  var FORMAT_KEY = { trivia: "trivia", musical: "musical", musical_bingo: "musical", bingo: "bingo", bingo90: "bingo", raffle: "raffle", members: "members", members_draw: "members" };

  function vvEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return doc.getElementById(id); }
  function n(x) { return Number(x || 0).toLocaleString("en-AU"); }
  function money(cents) { return "$" + (Number(cents || 0) / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  /* ---- times: the venue's own, Brisbane in brackets when it differs ---- */
  /* Built from the parts, never the browser's own sentence: engines word "Sat 14 Nov, 8:02 pm" differently. */
  function pick(t, tz, opts) {
    var o = {};
    try { new Intl.DateTimeFormat("en-AU", Object.assign({ timeZone: tz || BNE }, opts)).formatToParts(new Date(t)).forEach(function (p) { o[p.type] = p.value; }); } catch (e) {}
    return o;
  }
  function clockIn(t, tz) {
    var o = pick(t, tz, { hour: "numeric", minute: "2-digit", hour12: true });
    return o.hour ? o.hour + ":" + o.minute + String(o.dayPeriod || "").toLowerCase().replace(/[^apm]/g, "") : "";
  }
  function partsIn(t, tz) {
    var o = pick(t, tz, { weekday: "short", day: "numeric", month: "short" });
    return o.weekday ? o.weekday + " " + o.day + " " + o.month + ", " + clockIn(t, tz) : new Date(t).toISOString().slice(0, 16).replace("T", " ");
  }
  function when(iso, tz) {
    var t = Date.parse(iso || ""); if (isNaN(t)) return "";
    var own = partsIn(t, tz || BNE), bne = partsIn(t, BNE);
    if (!tz || tz === BNE || own === bne) return own;
    return own + " (Brisbane " + (own.slice(0, 10) === bne.slice(0, 10) ? clockIn(t, BNE) : bne) + ")";
  }
  function dayOnly(iso, tz) {
    var t = Date.parse(iso || ""); if (isNaN(t)) return "";
    try { return new Date(t).toLocaleDateString("en-AU", { timeZone: tz || BNE, day: "numeric", month: "short", year: "numeric" }); } catch (e) { return ""; }
  }

  /* ---- pieces ---- */
  function kv(k, v) { return v === "" || v == null ? "" : '<div class="vvkv"><span class="k">' + vvEsc(k) + '</span><span class="v">' + v + "</span></div>"; }
  function onOff(on, known) { return known === false ? '<span class="vvdim">not set up yet</span>' : (on ? '<span class="badge live">On</span>' : '<span class="badge idle">Off</span>'); }
  function section(key, title, summary, body) {
    return '<details class="vvsec" data-vvsec="' + key + '"' + (isWide() ? " open" : "") + '><summary><span class="t">' + vvEsc(title) + '</span>'
      + '<span class="s" data-vvsum="' + key + '">' + (summary || "") + '</span><span class="chev" aria-hidden="true"></span></summary>'
      + '<div class="b" data-vvbody="' + key + '">' + body + "</div></details>";
  }
  function isWide() { try { return !(root.matchMedia && root.matchMedia("(max-width:860px)").matches); } catch (e) { return true; } }
  function link(pane, words) { return '<button type="button" class="vvlink" data-vvgo="' + vvEsc(pane) + '">' + vvEsc(words) + "</button>"; }
  function telHref(num) { var d = String(num || "").replace(/[^\d+]/g, ""); return d ? "tel:" + d : ""; }
  function wait(words) { return '<div class="vvdim">' + vvEsc(words || "Looking…") + "</div>"; }
  function onlyFor(words) { return '<div class="vvdim">' + vvEsc(words) + "</div>"; }

  /* Games used, in Dean's order, from the all-time stats (venue-detail) or, failing that, the recent nights. */
  function gamesUsed(stats, nights) {
    var c = {};
    if (stats && stats.games && Object.keys(stats.games).length) {
      Object.keys(stats.games).forEach(function (f) { var k = FORMAT_KEY[f] || f; c[k] = (c[k] || 0) + Number(stats.games[f] || 0); });
    } else {
      (nights || []).forEach(function (x) { (x.formats || []).forEach(function (f) { var k = FORMAT_KEY[f] || f; c[k] = (c[k] || 0) + 1; }); });
    }
    var keys = Object.keys(c).sort(function (a, b) {
      var ia = GAME_ORDER.indexOf(a), ib = GAME_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    return keys.map(function (k) { return { key: k, count: c[k] }; });
  }
  function gamesHtml(list, label) {
    if (!list.length) return '<div class="vvdim">No games played yet.</div>';
    return '<div class="vvgames">' + list.map(function (g) {
      return '<div class="vvgame"><span class="g">' + vvEsc(label(g.key)) + '</span><span class="c">' + n(g.count) + (g.count === 1 ? " game" : " games") + "</span></div>";
    }).join("") + "</div>";
  }

  function nightsHtml(res, tz, label, all) {
    var list = (res && res.nights) || [];
    if (!list.length) return '<div class="vvdim">No nights yet. This venue has never opened a game.</div>';
    var shown = all ? list : list.slice(0, 8);
    var rows = shown.map(function (x) {
      var what = (x.formats && x.formats.length)
        ? x.formats.map(label).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(", ")
        : (x.kind === "report" ? label("bingo") : "Nothing started");
      var how = x.abandoned ? '<span class="vvwarn">opened, nobody played</span>'
        : x.status === "finished" ? "finished" : x.status === "cancelled" ? "cancelled" : x.ended_at ? "ended" : "not ended";
      return '<div class="vvnight"><div class="w">' + vvEsc(when(x.at, tz)) + '</div><div class="d"><b>' + vvEsc(what) + "</b> &middot; "
        + n(x.players) + (x.players === 1 ? " player" : " players") + (x.tickets ? " &middot; " + n(x.tickets) + " tickets" : "") + " &middot; " + how + "</div></div>";
    }).join("");
    var more = !all && list.length > shown.length ? '<button type="button" class="mini" data-vvallnights="1">Show all ' + list.length + " nights</button>" : "";
    return '<div class="vvnights">' + rows + "</div>" + more;
  }
  function nightsSummary(res, stats) {
    var bits = [];
    if (stats && stats.ok) {
      bits.push(n(stats.nights) + (stats.nights === 1 ? " night" : " nights"));
      bits.push(n(stats.totalPlayers) + " players");
    } else if (res && res.nights) bits.push(n(res.nights.length) + " recent nights");
    if (res && res.days_quiet != null) bits.push(res.days_quiet === 0 ? "played today" : "last " + n(res.days_quiet) + (res.days_quiet === 1 ? " day ago" : " days ago"));
    return bits.join(", ");
  }
  function statsHtml(stats, res, tz) {
    if (!stats || !stats.ok) return "";
    var avg = stats.nights ? Math.round(stats.totalPlayers / stats.nights) : 0;
    return '<div class="vvtiles">'
      + '<div class="vvtile"><span class="k">Nights</span><span class="v">' + n(stats.nights) + "</span></div>"
      + '<div class="vvtile"><span class="k">Players</span><span class="v">' + n(stats.totalPlayers) + "</span></div>"
      + '<div class="vvtile"><span class="k">Average a night</span><span class="v">' + n(avg) + "</span></div>"
      + '<div class="vvtile"><span class="k">Regulars</span><span class="v">' + n(stats.regulars) + "</span></div>"
      + "</div>"
      + (stats.biggest && stats.biggest.at ? '<div class="vvdim">Biggest night ' + n(stats.biggest.players) + " players, " + vvEsc(dayOnly(stats.biggest.at, tz)) + ". Regulars are phones seen on more than one night.</div>" : "");
  }

  /* Player feedback, HQ only: counts of all three, and every "Not for me" with its reasons and words. */
  function feedbackHtml(months, venueId) {
    var tot = { loved: 0, good: 0, not_for_me: 0 }, bad = [], good = [], miss = false, err = "";
    (months || []).forEach(function (r) {
      if (!r || r.error) { err = (r && r.error) || "Could not read the feedback."; return; }
      if (r.missing_notes_table) miss = true;
      (r.venues || []).forEach(function (v) { if (v.venue_id !== venueId) return; tot.loved += v.loved || 0; tot.good += v.good || 0; tot.not_for_me += v.not_for_me || 0; });
      (r.notes || []).forEach(function (x) { if (x.rating === 1) bad.push(x); else if (x.rating === 2 && (x.note || (x.tags || []).length)) good.push(x); });
    });
    if (err && !tot.loved && !tot.good && !tot.not_for_me) return { html: '<div class="vvdim">' + vvEsc(err) + "</div>", sum: "" };
    var all = tot.loved + tot.good + tot.not_for_me;
    function noteRow(x) {
      return '<div class="vvfb"><div class="w">' + vvEsc(x.night || "") + " &middot; " + vvEsc(x.format || "") + (x.has_ticket ? ' &middot; <span class="badge gold">asked for a reply, help desk ticket</span>' : "") + "</div>"
        + ((x.tags || []).length ? '<div class="tg">' + (x.tags || []).map(vvEsc).join(", ") + "</div>" : "")
        + (x.note ? '<div class="nt">&ldquo;' + vvEsc(x.note) + "&rdquo;</div>" : "") + "</div>";
    }
    var html = '<div class="vvtiles">'
      + '<div class="vvtile"><span class="k">Loved it</span><span class="v">' + n(tot.loved) + "</span></div>"
      + '<div class="vvtile"><span class="k">Good</span><span class="v">' + n(tot.good) + "</span></div>"
      + '<div class="vvtile' + (tot.not_for_me ? " bad" : "") + '"><span class="k">Not for me</span><span class="v">' + n(tot.not_for_me) + "</span></div></div>"
      + '<div class="vvh">Not for me</div>'
      + (bad.length ? bad.map(noteRow).join("") : '<div class="vvdim">' + (tot.not_for_me ? "No reasons given." : "None. Nobody has said Not for me.") + "</div>")
      + (good.length ? '<div class="vvh">Good, with what would make it better</div>' + good.map(noteRow).join("") : "")
      + '<div class="vvdim">This month and last month. HQ only: the venue sees Loved it and Good counts, never who said what.'
      + (miss ? " Reasons and words appear once migration 137 is run." : "") + "</div>";
    return { html: html, sum: all ? n(all) + " ratings, " + n(tot.not_for_me) + " Not for me" : "no ratings yet" };
  }

  function billingHtml(f, hist, det) {
    var out = "";
    if (hist && !hist.error) out += kv("Subscription", H.subLine(hist.subscription, f.v));
    else if (hist && hist.error) out += kv("Subscription", '<span class="vvdim">' + vvEsc(hist.error) + "</span>");
    if (det && !det.error) {
      if (det.rate && det.rate.cents) out += kv("Rate", money(det.rate.cents) + " a player" + (det.rate.founding ? " (founding price)" : ""));
      if (det.with_us && det.with_us.words) out += kv("With us", vvEsc(det.with_us.words));
      if (det.about_spend_cents) out += kv("Paid so far, about", money(det.about_spend_cents));
      if (det.overage_cents) out += kv("Extra players, all time", money(det.overage_cents));
      if (det.last_day) out += kv("Last day", vvEsc(det.last_day.day + " " + det.last_day.date));
    }
    var u = f.usage;
    if (u) out += kv("This month so far", n(u.nights) + (u.nights === 1 ? " night" : " nights") + ", busiest " + n(u.peak_billable_players) + " players" + (u.overage_players ? ", " + n(u.overage_players) + " over the plan" : ""));
    else if (f.meterAsked) out += kv("This month so far", '<span class="vvdim">' + (f.meterErr ? vvEsc(f.meterErr) + ' <button type="button" class="mini" data-vvmeter="1">Try again</button>' : "no metered night yet") + "</span>");
    if (f.discountWords && f.discountWords.length) out += kv("Discounts", f.discountWords.map(vvEsc).join("<br>"));
    return (out || '<div class="vvdim">Nothing on file yet.</div>') + '<div class="vvlinks">' + link("billing", "Open Billing") + link("usage", "Open Usage") + "</div>";
  }

  function peopleHtml(f) {
    var p = f.prospect, out = "";
    if (p) {
      var num = p.mobile || p.phone || "";
      out += '<div class="vvperson"><div class="nm">' + vvEsc(p.contact_name || "Contact") + ' <span class="badge grouped">Prospect contact</span></div>'
        + (num ? '<div class="ln"><span class="mono">' + vvEsc(num) + '</span> <a class="mini win" href="' + vvEsc(telHref(num)) + '">Call</a></div>' : "")
        + (p.email ? '<div class="ln">' + vvEsc(p.email) + "</div>" : "")
        + (p.called ? '<div class="ln vvdim">Called ' + vvEsc(dayOnly(p.called.at, f.tz)) + (p.called.by ? " by " + vvEsc(p.called.by) : "") + (p.called.note ? ": " + vvEsc(p.called.note) : "") + "</div>" : "")
        + "</div>";
    }
    /* A paying venue's contact (the account's contact, from /admin/venue-contacts: owner and accounts only, the same read
       the Cancelled cards use). Shown when there is no prospect card, or when it is a different number. */
    var c = f.contact, cnum = c && c.phone ? String(c.phone).trim() : "";
    var pnum = p ? String(p.mobile || p.phone || "").replace(/\D/g, "") : "";
    if (c && (c.name || cnum) && (!p || cnum.replace(/\D/g, "") !== pnum)) {
      out += '<div class="vvperson"><div class="nm">' + vvEsc(c.name || "Contact") + ' <span class="badge idle">Account contact</span></div>'
        + (cnum && telHref(cnum).length > 8 ? '<div class="ln"><span class="mono">' + vvEsc(cnum) + '</span> <a class="mini win" href="' + vvEsc(telHref(cnum)) + '">Call</a></div>'
          : '<div class="ln vvdim">No phone on file.</div>')
        + "</div>";
    }
    if (f.accountEmail) out += kv("Account email", vvEsc(f.accountEmail));
    /* Account manager (INBOX 1016; row 19 "on the venue's HQ page"): vp-account-manager-hq.js draws its own choice here. */
    if (f.canBilling) out += '<div data-vpam="' + vvEsc(f.v.id) + '"></div>';
    out += f.canBilling ? '<div class="vplogins" data-vplogins="' + vvEsc(f.v.id) + '"></div>' : onlyFor("Logins are for owner and accounts HQ logins.");
    return out;
  }

  function settingsHtml(f) {
    var s = f.settings || {};
    return kv("Club or pub", vvEsc(s.entity || "Not asked yet"))
      + kv("Paid entry", onOff(s.paidEntry))
      + kv("Unlimited nights", onOff(s.weeklyOff, s.weeklyOffKnown))
      + kv("Purchase raffle", onOff(s.praffle, s.praffleKnown))
      + kv("Number bingo", onOff(s.bingoOn, s.bingoOnKnown))
      + kv("One-night pass", vvEsc(s.nightPass || "None given"))
      + kv("Logo on our website", onOff(s.logoSite, s.logoSiteKnown))
      + kv("Rules accepted", s.complianceAt ? vvEsc(dayOnly(s.complianceAt, f.tz)) : '<span class="vvdim">not yet</span>')
      + '<div class="vvlinks"><button type="button" class="vvlink" data-vvdetails="' + vvEsc(f.v.id) + '">Change these in the venue list</button>'
      + '<a class="vvlink" href="settings.html?venue=' + encodeURIComponent(f.v.id) + '">Venue settings</a></div>';
  }

  function accountHtml(f) {
    var v = f.v;
    return kv("Venue", "<b>" + vvEsc(v.name) + "</b>")
      + kv("State", v.au_state ? vvEsc(v.au_state) + (v.postcode ? " " + vvEsc(v.postcode) : "") : '<span class="vvwarn">no postcode, so no state</span>')
      + kv("Time", vvEsc(f.tzWords))
      + kv("Account", f.accountWords)
      + kv("Plan", f.players != null ? n(f.players) + " players" : '<span class="vvdim">not set</span>')
      + kv("Set up", vvEsc(dayOnly(v.created_at, f.tz)))
      + kv("Screen", (v.slug ? '<span class="mono">venueplay.com.au/tv?venue=' + vvEsc(v.slug) + "</span><br>" : "") + (f.screenBadge || "") + " " + (f.tvBadge || ""))
      + (f.cxReason || "");
  }

  function shellHtml(f) {
    var v = f.v;
    var acts = '<button type="button" class="btn ghost" data-viewas="' + vvEsc(v.id) + '">View as</button>'
      + (f.prospect ? '<button type="button" class="btn ghost" data-vvgo="prospects">Prospects card</button>' : "");
    var left = section("account", "Account and plan", f.players != null ? n(f.players) + " players" : "", accountHtml(f))
      + section("billing", "Billing", "", f.canBilling ? wait() : onlyFor("Billing is for owner and accounts HQ logins."))
      + section("people", "People", f.prospect && f.prospect.contact_name ? vvEsc(f.prospect.contact_name) : "", peopleHtml(f))
      + section("settings", "Settings", "", settingsHtml(f));
    var right = section("nights", "Nights and players", "", f.canBilling ? wait() : onlyFor("Nights are for owner and accounts HQ logins."))
      + section("games", "Games used", "", f.canBilling ? wait() : onlyFor("Games are for owner and accounts HQ logins."))
      + section("feedback", "Player feedback", "", wait())
      + section("help", "Help desk", "", '<div class="vphd" data-vphd="' + vvEsc(v.id) + '"></div>')
      + section("journey", "Journey", "", f.canBilling ? '<div data-vpjourney="' + vvEsc(v.id) + '"></div>' : onlyFor("The journey is for owner and accounts HQ logins."));
    /* THE PLACE FOR THE ACCOUNT HISTORY TIMELINE (INBOX 244, 298.2). Full width under both columns. A later job fills
       [data-vvbody="history"] from one Worker read; until then it says plainly what will be here. */
    var history = section("history", "Account history", "coming later",
      '<div class="vvdim" data-vvhistory="' + vvEsc(v.id) + '">Coming later: one timeline of sign-ins, who cancelled and how, games, emails and billing, '
      + "each line naming the team member who did it. Until then the nights, billing, help desk and journey blocks above are the record.</div>");
    return '<div class="vvtop"><button type="button" class="mini" data-vvback="1">&larr; Back to ' + vvEsc(f.backWords) + "</button></div>"
      + '<div class="vvhead"><div><h2 class="vvname">' + vvEsc(v.name) + "</h2>"
      + '<div class="vvsub">' + vvEsc([v.au_state, "set up " + dayOnly(v.created_at, f.tz)].filter(Boolean).join(", ")) + "</div>"
      + '<div class="vvbadges">' + (f.badges || "") + "</div></div>"
      + '<div class="vvacts">' + acts + "</div></div>"
      + '<div class="vvgrid"><div class="vvcol">' + left + '</div><div class="vvcol">' + right + "</div></div>"
      + '<div class="vvhist">' + history + "</div>"
      + '<div class="vvfoot">Read only. To change the venue, use Change these in the venue list. Times are the venue\'s own, with Brisbane in brackets when it differs. Text-code sign-ins and who hosted a night are not recorded yet, so they are not on this page.</div>';
  }

  var CSS = ".vvtop{margin:0 0 14px}.vvhead{display:flex;gap:14px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;margin:0 0 18px}"
    + ".vvname{font-family:'Hanken Grotesk',sans-serif;font-weight:800;color:#fff;font-size:24px;line-height:1.2;margin:0}"
    + ".vvsub{color:var(--muted);font-size:13px;margin:4px 0 8px}.vvbadges{display:flex;gap:6px;flex-wrap:wrap}"
    + ".vvacts{display:flex;gap:8px;flex-wrap:wrap}"
    + ".vvgrid{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:16px;align-items:start}.vvcol{display:flex;flex-direction:column;gap:14px;min-width:0}.vvhist{margin-top:16px}"
    + ".vvsec{background:linear-gradient(180deg,#131315,#0e0e10);border:1px solid var(--line);border-radius:16px;overflow:hidden}"
    + ".vvsec>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;padding:15px 18px;min-height:52px}"
    + ".vvsec>summary::-webkit-details-marker{display:none}"
    + ".vvsec>summary .t{font-family:'Hanken Grotesk',sans-serif;font-weight:800;color:#fff;font-size:16px;flex:none}"
    + ".vvsec>summary .s{margin-left:auto;color:var(--muted);font-size:12px;text-align:right;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
    + ".vvsec>summary .chev{width:8px;height:8px;border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);transform:rotate(45deg);flex:none;margin:-4px 2px 0 4px;transition:transform .15s}"
    + ".vvsec[open]>summary .chev{transform:rotate(-135deg);margin-top:4px}"
    + ".vvsec>.b{padding:0 18px 16px;font-size:13px;color:var(--text)}"
    + ".vvkv{display:grid;grid-template-columns:130px minmax(0,1fr);gap:10px;padding:7px 0;border-bottom:1px solid var(--line-2)}.vvkv:last-of-type{border-bottom:none}"
    + ".vvkv .k{color:var(--muted);font-size:12.5px}.vvkv .v{min-width:0;overflow-wrap:anywhere}"
    + ".vvdim{color:var(--muted);font-size:12px;line-height:1.5;margin:8px 0 0}.vvwarn{color:var(--roll)}"
    + ".vvh{font-family:'Hanken Grotesk',sans-serif;font-weight:700;color:var(--text);font-size:13px;margin:14px 0 6px}"
    + ".vvlinks{display:flex;gap:14px;flex-wrap:wrap;margin-top:12px}"
    + ".vvlink{background:none;border:none;color:var(--pink);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;padding:6px 0;text-decoration:none}.vvlink:hover{text-decoration:underline}"
    + ".vvtiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 6px}"
    + ".vvtile{background:var(--ink-3);border:1px solid var(--line-2);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:4px;min-width:0}"
    + ".vvtile .k{font-size:11px;color:var(--muted);font-weight:700;font-family:'Hanken Grotesk',sans-serif}.vvtile .v{font-family:'Anton',sans-serif;font-size:24px;color:#fff;line-height:1}"
    + ".vvtile.bad{border-color:rgba(245,165,36,.4)}.vvtile.bad .v{color:var(--roll)}"
    + "[data-vvbody=feedback] .vvtiles{grid-template-columns:repeat(3,minmax(0,1fr))}"
    + ".vvnights{display:flex;flex-direction:column}.vvnight{padding:8px 0;border-bottom:1px solid var(--line-2)}.vvnight:last-child{border-bottom:none}"
    + ".vvnight .w{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:11.5px;color:var(--faint)}.vvnight .d{margin-top:2px}"
    + ".vvnights+.mini{margin-top:10px}"
    + ".vvgames{display:flex;flex-direction:column}.vvgame{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line-2)}.vvgame:last-child{border-bottom:none}"
    + ".vvgame .g{font-weight:700;color:#fff}.vvgame .c{font-family:'JetBrains Mono',ui-monospace,monospace;color:var(--muted)}"
    + ".vvfb{background:var(--ink-3);border:1px solid var(--line-2);border-radius:10px;padding:9px 12px;margin:0 0 8px}"
    + ".vvfb .w{font-size:11.5px;color:var(--faint)}.vvfb .tg{margin-top:3px;color:var(--text);font-weight:600}.vvfb .nt{margin-top:4px;color:var(--text)}"
    + ".vvperson{padding:6px 0 10px;border-bottom:1px solid var(--line-2);margin-bottom:4px}.vvperson .nm{font-weight:700;color:#fff;display:flex;gap:8px;align-items:center;flex-wrap:wrap}"
    + ".vvperson .ln{margin-top:5px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;overflow-wrap:anywhere}"
    + ".vvsec .vphd,.vvsec .vplogins>div,.vvsec [data-vpjourney]>div{margin-top:0!important;padding-top:0!important;border-top:none!important}"
    + ".vvsec .vphdh>b,.vvsec [data-vpjourney]>div>b{display:none}.vvsec .vphdh{justify-content:flex-end}.vvsec [data-vpjourney] .note{margin-top:0!important}"
    + ".vvfoot{color:var(--faint);font-size:12px;margin:18px 0 0;line-height:1.5}"
    + "@media (max-width:860px){.vvgrid{grid-template-columns:minmax(0,1fr)}.vvcol{gap:10px}.vvgrid{gap:10px}}"
    + "@media (max-width:520px){.vvacts{width:100%}.vvacts .btn{flex:1 1 0}.vvkv{grid-template-columns:104px minmax(0,1fr)}"
    + ".vvtiles{grid-template-columns:repeat(2,minmax(0,1fr))}.vvsec>summary{padding:14px 14px}.vvsec>.b{padding:0 14px 14px}.vvname{font-size:21px}}";
  function style() {
    if ($("vvStyle")) return;
    var st = doc.createElement("style"); st.id = "vvStyle"; st.textContent = CSS; doc.head.appendChild(st);
  }

  function setBody(key, html) { var b = doc.querySelector('[data-vvbody="' + key + '"]'); if (b) b.innerHTML = html; }
  function setSum(key, html) { var b = doc.querySelector('[data-vvsum="' + key + '"]'); if (b) b.innerHTML = html; }

  /* ---- open one venue ---- */
  function open(id, back) {
    if (!H) return false;
    var f = H.facts(id);
    var pane = $("paneVenue");
    if (!f || !pane) return false;
    style();
    S.id = id; S.back = back || S.back || "venues"; S.hist = null; S.det = null;
    var seq = ++S.seq;
    f.backWords = H.paneWords ? H.paneWords(S.back) : "Venues";
    pane.innerHTML = shellHtml(f);
    H.show("venue");
    try { if (root.history && root.history.replaceState) root.history.replaceState(null, "", "#venue=" + encodeURIComponent(id)); } catch (e) {}
    /* Straight to the venue, past the headline cards and the tabs (on a phone they fill the first screen). */
    try { var top = pane.getBoundingClientRect ? pane.getBoundingClientRect().top + (root.pageYOffset || 0) - 64 : 0; root.scrollTo(0, Math.max(0, top)); } catch (e) {}
    /* The blocks that already exist elsewhere in HQ draw themselves into this page. */
    if (H.helpdesk) H.helpdesk(id);
    if (f.canBilling && H.logins) H.logins(id, f.v.name);
    if (f.canBilling && H.journey) H.journey(id);
    if (f.canBilling && H.manager) H.manager(id);
    var tz = f.tz;
    if (f.canBilling) {
      Promise.all([
        H.post("/admin/venue-history", { venue_id: id }),
        H.get("/admin/venue-detail?venue_id=" + encodeURIComponent(id))
      ]).then(function (r) {
        if (seq !== S.seq) return;
        var hist = r[0] || { error: "No answer." }, det = r[1] || { error: "No answer." };
        S.hist = hist; S.det = det;
        setBody("billing", billingHtml(H.facts(id) || f, hist, det));
        setSum("billing", hist.subscription && hist.subscription.state ? vvEsc(hist.subscription.state === "active" ? "paying" : hist.subscription.state.replace(/_/g, " ")) : "");
        var stats = det && !det.error ? det.stats : null;
        setBody("nights", hist.error ? '<div class="vvdim">' + vvEsc(hist.error) + "</div>" : statsHtml(stats, hist, tz) + nightsHtml(hist, tz, H.formatLabel, false));
        setSum("nights", hist.error ? "" : vvEsc(nightsSummary(hist, stats)));
        var g = gamesUsed(stats, hist.nights);
        setBody("games", gamesHtml(g, function (k) { return H.formatLabel(k); }) + '<div class="vvdim">' + (stats && stats.ok ? "Every game this venue has played." : "From the last 60 nights.") + "</div>");
        setSum("games", vvEsc(g.slice(0, 2).map(function (x) { return H.formatLabel(x.key); }).join(", ")));
      }, function () {
        if (seq !== S.seq) return;
        setBody("billing", '<div class="vvdim">Could not load that just now.</div>'); setBody("nights", '<div class="vvdim">Could not load that just now.</div>'); setBody("games", "");
      });
    }
    var now = new Date(), m0 = monthKey(now), m1 = lastMonth(m0);
    Promise.all([H.post("/admin/feedback", { venue_id: id, month: m0 }), H.post("/admin/feedback", { venue_id: id, month: m1 })]).then(function (r) {
      if (seq !== S.seq) return;
      var fb = feedbackHtml(r, id);
      setBody("feedback", fb.html); setSum("feedback", vvEsc(fb.sum));
    }, function () { if (seq === S.seq) setBody("feedback", '<div class="vvdim">Could not load that just now.</div>'); });
    return true;
  }
  /* Last month counted from the Brisbane month itself (m0), never from the UTC month: on the 1st before 10am in
     Brisbane the UTC month is still the one before, which made "last month" two months back. */
  function lastMonth(m) { var y = +m.slice(0, 4), mo = +m.slice(5, 7); return mo === 1 ? (y - 1) + "-12" : y + "-" + ("0" + (mo - 1)).slice(-2); }
  function monthKey(d) {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: BNE, year: "numeric", month: "2-digit" }).format(d).slice(0, 7); }
    catch (e) { return d.toISOString().slice(0, 7); }
  }
  /* Leaving the page empties it, so its help desk, logins, journey and account manager boxes never sit hidden beside the
     list's own Details boxes for the same venue. */
  function clear() { var p = $("paneVenue"); if (p) p.innerHTML = ""; }
  /* Leaving by any road (Back, a link, or hq.html's own tabs and menu, which call this from goPane): empty the page,
     drop any answer still on its way, and take #venue= off the address so a reload opens the screen, not this page. */
  function leave() {
    S.id = null; S.seq++; clear();
    try { if (root.history && root.history.replaceState && /^#venue=/.test(root.location.hash || "")) root.history.replaceState(null, "", root.location.pathname + root.location.search); } catch (e) {}
  }
  function close() {
    leave();
    H.show(S.back || "venues");
  }
  function fromHash() {
    var m = /^#venue=([0-9a-fA-F-]{36})$/.exec((root.location && root.location.hash) || "");
    return m ? open(m[1], "venues") : false;
  }

  function onClick(e) {
    var t = e.target; if (!t || !t.closest) return;
    var pane = t.closest("#paneVenue"); if (!pane) return;
    if (t.closest("[data-vvback]")) { close(); return; }
    var go = t.closest("[data-vvgo]"); if (go) { var to = go.getAttribute("data-vvgo"); leave(); H.show(to); return; }
    var dv = t.closest("[data-vvdetails]"); if (dv) { var did = dv.getAttribute("data-vvdetails"); leave(); if (H.details) H.details(did); return; }
    if (t.closest("[data-vvmeter]")) {
      var mid = S.id;
      if (H.retryMeter) H.retryMeter().then(function () {
        if (S.id !== mid || !S.hist) return;
        setBody("billing", billingHtml(H.facts(mid) || {}, S.hist, S.det));
      });
      return;
    }
    var va = t.closest("[data-viewas]"); if (va) { H.viewAs(va.getAttribute("data-viewas"), va); return; }
    if (t.closest("[data-vvallnights]") && S.hist) { setBody("nights", statsHtml(S.det && S.det.stats, S.hist, (H.facts(S.id) || {}).tz) + nightsHtml(S.hist, (H.facts(S.id) || {}).tz, H.formatLabel, true)); }
  }

  root.VPVenuePage = {
    init: function (h) { H = h; if (doc && doc.addEventListener) doc.addEventListener("click", onClick); return root.VPVenuePage; },
    open: open, close: close, leave: leave, fromHash: fromHash,
    current: function () { var p = $("paneVenue"); return p && !/\bhidden\b/.test(p.className || "") ? S.id : null; },
    /* The screen the page was opened from: hq.html lights that tab and keeps the menu on its section. */
    back: function () { return S.back || "venues"; },
    /* The prospects list arrives on its own: when it does, the People block is drawn again with the contact. */
    refreshPeople: function () {
      var id = root.VPVenuePage.current(); if (!id || !H) return;
      var f = H.facts(id); if (!f) return;
      /* An open Show logins list stays open: a late prospects or contacts answer redraws People, so the logins box
         as it stands (its list already shown) is kept and put back, not drawn again shut. */
      var pb = doc.querySelector('[data-vvbody="people"]'), lb = pb && pb.querySelector ? pb.querySelector("[data-vplogins]") : null;
      var ll = lb && lb.querySelector ? lb.querySelector(".vploginlist") : null, keep = ll && ll.innerHTML ? lb : null;
      setBody("people", peopleHtml(f));
      setSum("people", f.prospect && f.prospect.contact_name ? vvEsc(f.prospect.contact_name) : "");
      var nb = keep && pb.querySelector ? pb.querySelector("[data-vplogins]") : null;
      if (nb && nb.parentNode) nb.parentNode.replaceChild(keep, nb);
      else if (f.canBilling && H.logins) H.logins(id, f.v.name);
      if (f.canBilling && H.manager) H.manager(id);
    },
    _t: { when: when, gamesUsed: gamesUsed, nightsHtml: nightsHtml, feedbackHtml: feedbackHtml, billingHtml: billingHtml, shellHtml: shellHtml,
          peopleHtml: peopleHtml, settingsHtml: settingsHtml, nightsSummary: nightsSummary, S: S }
  };
})(typeof window !== "undefined" ? window : this);
