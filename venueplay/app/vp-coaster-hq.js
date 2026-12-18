/* ============================================================================
   HQ > SALES > COASTER (Dean, 4 Nov 2026, /live-here-now v2; migration 153). Loaded by app/hq.html with one line,
   after vp-prospects-hq.js. It sat at the bottom of Prospects until the HQ menu (step 1, 18 Nov 2026) gave it its own
   tab: it draws inside #paneCoaster, loads when that tab opens, and turns the tab on when the prospects list arrives
   (the same owner and accounts rule as Prospects).

   All 10,000 drink coasters carry ONE QR. A player gives a first name, picks where they are playing from
   what is in venueplay (customers, prospects and coaster venues) or types a pub that is not listed, and
   lands on that place's board. This section is where HQ sees and runs those places:
     Coaster venues (no emails)   places Dean handed coasters to: name, suburb, postcode, logo. Not a
                                  venueplay venue, no login, no email address, so nothing is ever sent
                                  to them. "Make it a normal prospect" opens hq.html's own Set up a
                                  prospect form, pre-filled and carrying the coaster id
                                  (window.hqProspectPrefill); the Worker moves the board only after the
                                  prospect is fully set up, and from then the normal emails start.
     Venues players added (possible new leads)    "Can't find your venue? Add it" (INBOX 232): name,
                                  suburb, state, website, how many asked, lead_guard's name note. HQ adds
                                  it to the picker, keeps it as a possible lead, or marks it not a venue.
                                  Never cold email from here.
     Players at venues on our list                 venues from our licensed list (not on venueplay) with play.
     Venues on venueplay with coaster play         customers and prospects (a prospect with coaster play
                                  is a lead too, Dean item 9), each with its coaster sign-up switch (OFF
                                  until HQ turns it on).
     Coaster leads (Jobs row 451, migration 214)   at the top: "Coasters sent" (packs marked sent, counted from
                                  the first pack's day) and "Played here, no coasters sent" (non-customers with play,
                                  most players first). Counts only, a sales line to copy, and one "Coasters sent"
                                  form (date + how many) that a prospect's card opens through VPCoaster.packFor.
     New since you last looked (Dean, 11 Dec 2026: coasters go to Sales > Coaster, not Support) at the very top: a pub on
                                  our list had a round (the game Worker's coaster play alert, no help desk ticket). Pub,
                                  suburb, players that night, time, new lead or prospect; Seen clears it for this login.
                                  The count is the Coaster tab's red count (and so the Sales menu's), loaded as soon as
                                  the tab is offered, before anybody opens it. A phone buzz for a new lead opens #coaster.
   The billing Worker answers owner and accounts only: POST /admin/coaster/list, /add, /remove, /review,
   /optins, /leads, /pack, /alerts. Before
   migration 153 it answers need_migration 153 and this says "not switched on yet" in plain words.
   House rules: no em dashes, lowercase venueplay, every name escaped, nothing under 15px.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  var API = root.VP_PROSPECTS_API || "https://api.venueplay.com.au";
  var S = { data: null, leads: null, alerts: null, loading: false, busy: false, logo: null, msg: null, packFor: null, packMsg: null, lastHowMany: null };

  function cqEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return doc.getElementById(id); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  /* Coaster players are different first names in the rounds (or phones in a venue's own sign-ups), so two Sams on one
     night are one: a floor, never an exact count. Shown as "at least N players" wherever the number appears (follow-up
     7 Dec 2026, main 1181 (e)). None is still "0 players". */
  function atLeast(n) { n = n || 0; return n ? "at least " + plural(n, "player", "players") : plural(0, "player", "players"); }
  function where(c) { return [c.suburb, [c.postcode, c.state].filter(Boolean).join(" ")].filter(Boolean).join(", "); }
  function playText(r, d) {
    var rd = (d && d.round_days) || 30, pd = (d && d.player_days) || 7;
    if (!r.rounds_30d && !r.players_7d) return "No rounds played in the last " + rd + " days";
    return plural(r.rounds_30d || 0, "round", "rounds") + " in the last " + rd + " days, " +
      atLeast(r.players_7d) + " in the last " + pd + " days";
  }
  function logoHtml(c) {
    if (!/^https:\/\//i.test(String(c.logo_url || ""))) return '<span class="cqnologo">No logo</span>';
    return '<img class="cqlogo" alt="" src="' + cqEsc(c.logo_url) + '">';
  }
  function buttonsHtml(c) {
    return '<div class="cqacts">' +
      '<button type="button" class="btn pink" data-cq-switch="' + cqEsc(c.id) + '">Make it a normal prospect</button>' +
      '<button type="button" class="btn ghost" data-cq-pack="c:' + cqEsc(c.id) + '" data-cq-name="' + cqEsc(c.name) + '">Coasters sent</button>' +
      '<button type="button" class="btn ghost" data-cq-remove="' + cqEsc(c.id) + '">Remove</button></div>';
  }

  /* ---- one coaster venue, one lead, one venueplay venue with play ---- */
  function coasterRowHtml(c, d) {
    return '<div class="panel pad cqrow" data-cq-id="' + cqEsc(c.id) + '"><div class="cqtop">' + logoHtml(c) +
      '<div class="cqname">' + cqEsc(c.name) + '</div><span class="cqtag">No emails</span></div>' +
      '<div class="cqline">' + cqEsc(where(c) || "Postcode not known") + '</div>' +
      '<div class="cqline cqplay">' + cqEsc(playText(c, d)) + '</div>' + buttonsHtml(c) + "</div>";
  }
  /* A venue a player added: a possible new lead for review. Never emailed from here. */
  var REVIEW = { "new": "New", kept: "Kept as a possible lead" };
  function leadRowHtml(l, d) {
    var site = /^https:\/\//i.test(String(l.website || "")) ? '<a href="' + cqEsc(l.website) + '" target="_blank" rel="noopener noreferrer">' + cqEsc(String(l.website).replace(/^https:\/\//i, "")) + "</a>" : "No website given";
    return '<div class="panel pad cqrow" data-cq-id="' + cqEsc(l.id) + '"><div class="cqtop">' +
      '<div class="cqname">' + cqEsc(l.name) + '</div><span class="cqtag">' + cqEsc(REVIEW[l.review] || "New") + "</span></div>" +
      '<div class="cqline">' + cqEsc([l.suburb, l.state].filter(Boolean).join(", ") || "Suburb not known") + " &middot; " + site + "</div>" +
      '<div class="cqline cqplay">Added by ' + cqEsc(plural(l.asks || 1, "player", "players")) + (l.created_at ? ", first on " + cqEsc(lastText(l.created_at)) : "") + "</div>" +
      (l.guard_note ? '<div class="cqline cqwarn">Check: ' + cqEsc(l.guard_note) + "</div>" : "") +
      '<div class="cqacts"><button type="button" class="btn pink" data-cq-review="list" data-cq-for="' + cqEsc(l.id) + '">Add to the picker</button>' +
      (l.review === "kept" ? "" : '<button type="button" class="btn ghost" data-cq-review="keep" data-cq-for="' + cqEsc(l.id) + '">Keep as a possible lead</button>') +
      '<button type="button" class="btn ghost" data-cq-review="dismiss" data-cq-for="' + cqEsc(l.id) + '">Not a venue</button></div></div>';
  }
  var VSTATUS = { prospect: "a prospect", customer: "a customer", left: "archived", gone: "no longer on venueplay", listed: "not on venueplay" };
  function boardRowHtml(b, d) {
    var sw = "";
    if (b.kind === "venue" && b.status !== "gone" && b.status !== "left") {
      sw = '<div class="cqline">Sign-ups for ' + cqEsc(b.name || "this venue") + ' at the end of a round: <b>' + (b.optins ? "On" : "Off") + "</b></div>" +
        '<div class="cqacts"><button type="button" class="btn ' + (b.optins ? "ghost" : "pink") + '" data-cq-optins="' + (b.optins ? "off" : "on") + '" data-cq-for="' + cqEsc(b.venue_id) + '">' +
        (b.optins ? "Switch sign-ups off" : "Switch sign-ups on") + "</button></div>";
    }
    return '<div class="panel pad cqrow"><div class="cqtop"><div class="cqname">Coaster players at ' + cqEsc(b.name || "a venue") + "</div>" +
      '<span class="cqtag cqst-' + cqEsc(b.status) + '">' + cqEsc(VSTATUS[b.status] || b.status) + "</span></div>" +
      (b.kind === "listed" ? '<div class="cqline">' + cqEsc([b.suburb, b.state].filter(Boolean).join(", ")) + ", on our venue list</div>" : "") +
      '<div class="cqline cqplay">' + cqEsc(playText(b, d)) + "</div>" + sw +
      (b.status === "listed" || b.status === "prospect" ? '<div class="cqacts"><button type="button" class="btn ghost" data-cq-pack="' + cqEsc(b.board) + '" data-cq-name="' + cqEsc(b.name || "") + '">Coasters sent</button></div>' : "") + "</div>";
  }
  function addFormHtml() {
    return '<div class="panel pad cqadd"><div class="cqh3">Add a coaster venue</div>' +
      '<p class="cqp">A venue you have handed coasters to. Players can pick it and it gets its own board. It is not a venueplay venue and has no email address, so nothing is ever sent to it until you make it a normal prospect.</p>' +
      '<div class="formgrid">' +
      '<div class="field"><label for="cqName">Venue name</label><input type="text" id="cqName" maxlength="120" placeholder="e.g. The Royal Hotel" autocomplete="off"></div>' +
      '<div class="field"><label for="cqSuburb">Suburb</label><input type="text" id="cqSuburb" maxlength="60" placeholder="e.g. Paddington" autocomplete="off"></div>' +
      '<div class="field"><label for="cqPostcode">Postcode</label><input type="text" id="cqPostcode" maxlength="4" inputmode="numeric" class="mono" placeholder="e.g. 4064"></div>' +
      '<div class="field"><label for="cqLogo">Logo (optional, PNG or WebP, 1MB or less)</label><input type="file" id="cqLogo" accept="image/png,image/webp"></div>' +
      "</div>" +
      '<button type="button" class="btn pink" id="cqAdd">Add coaster venue</button>' +
      '<div class="cqmsg" id="cqMsg" role="status">' + (S.msg ? cqEsc(S.msg) : "") + "</div></div>";
  }

  /* ---- COASTER LEADS (Dean, 16 Nov 2026, Jobs row 451; migration 214): packs sent, and played with none sent ----
     COUNTS ONLY: the Worker (POST /admin/coaster/leads) sends no name, mobile or email of any player, and this draws
     none. "Coasters sent" (here, on a coaster row, or on a prospect's card through VPCoaster.packFor) opens one small
     form at the top of this box: the date (today) and how many, then Save (POST /admin/coaster/pack). */
  var MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dayText(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || "")); if (!m) return "";
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()] + " " + (+m[3]) + " " + MON3[+m[2] - 1];
  }
  function lastText(iso) {
    var t = Date.parse(iso || ""); if (!isFinite(t)) return "Not yet";
    return dayText(new Date(t + 10 * 3600000).toISOString().slice(0, 10));   // Brisbane, UTC+10 all year
  }
  /* "7:34pm" in Brisbane (UTC+10 all year), from an ISO time; "" when there is none. */
  function bneClock(iso) {
    var t = Date.parse(iso || ""); if (!isFinite(t)) return "";
    var d = new Date(t + 10 * 3600000), h = d.getUTCHours(), mi = ("0" + d.getUTCMinutes()).slice(-2);
    return ((h % 12) || 12) + ":" + mi + (h < 12 ? "am" : "pm");
  }
  /* MORE DETAIL (Jobs row "Coaster opt-ins: show more information in HQ", 15 Dec 2026): first played, right answers,
     how they found it (a mate's link or the coaster), came back another night, and night by night. Still counts only.
     A Worker from before this answers none of these fields, and the card then looks as it did. */
  function detailStatsHtml(r, d, sentList) {
    if (!("avg_right" in r)) return "";
    var rounds = r.rounds || 0, friend = r.from_friend || 0;
    /* Review 15 Dec: rounds are deleted after 35 days, so "First played" is the first KEPT round; the night, not the Brisbane day. */
    var firstNote = sentList ? "counted from " + dayText(r.rounds_from || r.first_sent_on) : "rounds are kept " + ((d && d.round_days) || 35) + " days";
    return statHtml("First played", r.first_night ? dayText(r.first_night) : lastText(r.first_played_at), firstNote) +
      statHtml("Right answers", r.avg_right == null ? "No finished rounds" : r.avg_right + " of 5", r.avg_right == null ? "" : "on average") +
      statHtml("How they found it", rounds ? plural(friend, "round", "rounds") + " from a mate's link" : "No finished rounds", rounds ? (friend === rounds ? "none started it themselves" : "the rest started it themselves") : "") +
      statHtml("Came back another night", String(r.came_back || 0), "matched by first name, so may include two people with the same name");
  }
  function nightsHtml(r) {
    var list = Array.isArray(r.nights) ? r.nights : [];
    if (!list.length) return "";
    var more = (r.nights_total || 0) - list.length;
    return '<div class="cqnights"><span class="cqk">Night by night (the venue\'s date, times in Brisbane time)</span>' +
      list.map(function (g) {
        var clock = bneClock(g.first_at);
        return '<div class="cqline">' + cqEsc(dayText(g.night) + ": " + atLeast(g.players) + ", " + plural(g.rounds || 0, "round", "rounds") + (clock ? ", first at " + clock : "")) + "</div>";
      }).join("") +
      (more > 0 ? '<div class="cqline">' + cqEsc("and " + plural(more, "earlier night", "earlier nights")) + "</div>" : "") + "</div>";
  }
  var LSTATUS = { prospect: "Prospect", customer: "Now a customer", coaster: "Coaster venue", added: "Added by a player", listed: "On our list" };
  function statHtml(k, v, note) {
    return '<div class="cqstat"><span class="cqk">' + cqEsc(k) + '</span><b>' + cqEsc(v) + "</b>" + (note ? '<span class="cqsn">' + cqEsc(note) + "</span>" : "") + "</div>";
  }
  function leadCardHtml(r, d, sentList) {
    var place = [r.suburb, r.state].filter(Boolean).join(", ");
    var stats = statHtml("Players", atLeast(r.players)) +
      statHtml("Rounds", String(r.rounds || 0), sentList && r.rounds_from && r.rounds_from !== r.first_sent_on ? "since " + dayText(r.rounds_from) : "") +
      statHtml("Asked for offers", r.ticked == null ? "Not asked" : String(r.ticked), r.ticked == null ? "no venueplay account" : "") +
      statHtml("Joined venueplay's list", r.venueplay_list == null ? "Not asked" : String(r.venueplay_list)) +
      statHtml("Last played", lastText(r.last_played_at)) + detailStatsHtml(r, d, sentList);
    var packs = sentList ? '<div class="cqline">' + (r.packs || []).map(function (p) {
      return "Sent " + cqEsc(dayText(p.sent_on)) + ": <b>" + cqEsc(plural(p.how_many, "coaster", "coasters")) + "</b>" +
        ' <button type="button" class="mini cqundo" data-cq-unpack="' + cqEsc(p.id) + '">Undo</button>';
    }).join("<br>") + "</div>" : "";
    var line = r.sales_line ? '<div class="cqsales"><span class="cqk">Sales line</span><span class="cqsl">' + cqEsc(r.sales_line) + "</span>" +
      '<button type="button" class="mini" data-cq-copy="' + cqEsc(r.board) + '">Copy</button></div>' : "";
    return '<div class="panel pad cqrow cqlead" data-cq-board="' + cqEsc(r.board) + '"><div class="cqtop"><div class="cqname">' + cqEsc(r.name || "A venue") + "</div>" +
      '<span class="cqtag cqst-' + cqEsc(r.status) + '">' + cqEsc(LSTATUS[r.status] || r.status) + "</span></div>" +
      (place ? '<div class="cqline">' + cqEsc(place) + "</div>" : "") + packs +
      '<div class="cqstats">' + stats + "</div>" + nightsHtml(r) + line +
      '<div class="cqacts"><button type="button" class="btn ' + (sentList ? "ghost" : "pink") + '" data-cq-pack="' + cqEsc(r.board) + '" data-cq-name="' + cqEsc(r.name || "") + '">' +
      (sentList ? "More coasters sent" : "Coasters sent") + "</button></div></div>";
  }
  function packFormHtml(d) {
    var f = S.packFor; if (!f) return "";
    var today = (d && d.today) || "";
    return '<div class="panel pad cqpack" id="cqPackForm"><div class="cqh3" style="margin-top:0">Coasters sent to ' + cqEsc(f.name || "this venue") + "</div>" +
      '<div class="formgrid"><div class="field"><label for="cqPackDate">Date sent</label><input type="date" id="cqPackDate" value="' + cqEsc(f.sent_on || today) + '"' + (today ? ' max="' + cqEsc(today) + '"' : "") + "></div>" +
      '<div class="field"><label for="cqPackN">How many coasters</label><input type="number" id="cqPackN" min="1" max="100000" step="1" inputmode="numeric" value="' + cqEsc(f.how_many || "") + '"></div></div>' +
      '<div class="cqacts"><button type="button" class="btn pink" id="cqPackSave">Save</button><button type="button" class="btn ghost" id="cqPackCancel">Cancel</button></div>' +
      '<div class="cqmsg" id="cqPackMsg" role="status">' + (S.packMsg ? cqEsc(S.packMsg) : "") + "</div></div>";
  }
  function leadsHtml(d) {
    var head = '<div class="cqh2">Coaster leads</div>';
    if (!d) return head + '<p class="cqp">Loading coaster leads...</p>';
    if (d.need_migration === 153) return "";   // the coaster section below says it once
    if (d.error) return head + '<div class="panel pad"><p class="cqp" style="margin:0">' + cqEsc(d.error) + "</p></div>";
    var sent = d.sent || [], un = d.unprompted || [];
    return head +
      '<p class="cqp">Counts only. No player\'s name or number is shown here, and a venue gets only the players who ticked its own box, once it signs up.</p>' +
      (d.need_migration === 214 ? '<div class="panel pad"><p class="cqp" style="margin:0">Coaster packs cannot be marked as sent until migration 214 has been run. The list of venues where people played is below.</p></div>' : "") +
      packFormHtml(d) + (S.packMsg && !S.packFor ? '<div class="cqmsg ok" role="status">' + cqEsc(S.packMsg) + "</div>" : "") +
      '<div class="cqh3">Coasters sent <span class="mono">' + sent.length + "</span></div>" +
      (sent.length ? '<p class="cqp">Counted from the day the first pack was sent. Rounds are kept ' + cqEsc(d.round_days || 35) + ' days, so an older pack counts the last ' + cqEsc(d.round_days || 35) + " days of rounds.</p>" +
        '<div class="cqlist">' + sent.map(function (r) { return leadCardHtml(r, d, true); }).join("") + "</div>"
        : '<p class="cqp">No packs marked as sent yet. Press Coasters sent on a prospect, a coaster venue or a venue below.</p>') +
      '<div class="cqh3">Played here, no coasters sent <span class="mono">' + un.length + "</span></div>" +
      '<p class="cqp">Venues that are not customers where people played Coaster Trivia anyway, most players first. These are the hottest leads.</p>' +
      (un.length ? '<div class="cqlist">' + un.map(function (r) { return leadCardHtml(r, d, false); }).join("") + "</div>"
        : '<p class="cqp">Nobody has played at a venue we have not sent coasters to.</p>');
  }
  /* ---- NEW SINCE YOU LAST LOOKED (Dean, 11 Dec 2026): the coaster play alerts, counts and pub only ---- */
  function alertWhen(a) {
    var day = a.night ? dayText(a.night) : lastText(a.at);
    var m = /^(\d{2}):(\d{2})$/.exec(String(a.clock || "")), h = m ? +m[1] : 0;
    return day + (m ? ", " + ((h % 12) || 12) + ":" + m[2] + (h < 12 ? "am" : "pm") : "");
  }
  function alertsHtml(d) {
    if (!d || d.need_migration || d._status === 404) return "";
    var head = '<div class="cqh2">New since you last looked';
    if (d.error) return head + '</div><div class="panel pad"><p class="cqp" style="margin:0">' + cqEsc(d.error) + "</p></div>";
    var list = d.alerts || [];
    head += ' <span class="mono">' + list.length + "</span></div>";
    if (!list.length) return head + '<p class="cqp">Nothing new. A pub on our list that has a Coaster Trivia round shows here first (and buzzes the phones when it is a new lead).</p>';
    return head + '<div class="panel pad cqnew"><p class="cqp">Coaster Trivia was played at these pubs. Counts only: no player\'s name or number.</p>' +
      list.map(function (a) {
        var place = [a.suburb].filter(Boolean).join(", ");
        return '<div class="cqnewrow" data-cq-alert="' + cqEsc(a.board) + '"><div class="cqtop"><div class="cqname">' + cqEsc(a.name || "A pub on our list") +
          (place ? ' <span class="cqsn">' + cqEsc(place) + "</span>" : "") + "</div>" +
          '<span class="cqtag ' + (a.lead ? "cqst-lead" : "cqst-prospect") + '">' + (a.lead ? "New lead" : "Prospect") + "</span></div>" +
          '<div class="cqline cqplay">' + cqEsc(atLeast(a.players)) + ", " + cqEsc(alertWhen(a)) + " (venue time)</div></div>";
      }).join("") +
      '<div class="cqacts"><button type="button" class="btn ghost" id="cqSeen">Seen</button></div></div>';
  }
  function setCount(n) {
    var b = $("cqTab"); if (!b) return;
    var sp = b.querySelector && b.querySelector(".tabcount");
    if (!sp) { sp = doc.createElement("span"); sp.className = "hdbadge tabcount"; b.appendChild(sp); }
    /* L9 (audit 18 Dec): a count that could not be read is "?", never a 0 that rolls up into Sales as nothing to do. */
    if (n === null) { sp.textContent = "?"; sp.hidden = false; if (sp.setAttribute) sp.setAttribute("aria-label", "an unknown number of new coaster alerts: they could not be read"); return; }
    sp.textContent = n > 99 ? "99+" : String(n || 0);
    sp.hidden = !n;
    if (sp.setAttribute) sp.setAttribute("aria-label", (n || 0) + " new coaster alerts");
  }
  function loadAlerts(body) {
    return post("/admin/coaster/alerts", body || {}).then(function (a) {
      if (a._status === 401 || a._status === 403) return a;   // not for this HQ role
      S.alerts = a;
      setCount(a.error ? null : (a.new_count || 0));
      return a;
    });
  }
  function seen(btn) {
    if (btn) { btn.disabled = true; btn.textContent = "Saving..."; }
    /* Review S5: Seen covers what was DRAWN, up to the newest alert on screen; one that came in since stays new. */
    var drawn = (S.alerts && S.alerts.alerts) || [], upto = drawn.length ? drawn[0].at : null;
    return loadAlerts(upto ? { seen: true, upto: upto } : { seen: true }).then(function (a) { draw(); return a; });
  }

  function sectionHtml(d) {
    var head = '<div class="cqh2">Coaster venues (no emails)</div>';
    if (!d) return head + '<p class="cqp">Loading coaster venues...</p>';
    if (d.need_migration === 153) return head + '<div class="panel pad"><p class="cqp" style="margin:0">Coaster venues are not switched on yet. They start working once migration 153 has been run.</p></div>';
    if (d.error) return head + '<div class="panel pad"><p class="cqp" style="margin:0">' + cqEsc(d.error) + "</p></div>";
    var coaster = d.coaster || [], leads = d.leads || [];
    var venues = (d.boards || []).filter(function (b) { return b.kind === "venue"; });
    var listed = (d.boards || []).filter(function (b) { return b.kind === "listed"; });
    return head + addFormHtml() +
      '<div class="cqh3">Coaster venues <span class="mono">' + coaster.length + "</span></div>" +
      (coaster.length ? '<div class="cqlist">' + coaster.map(function (c) { return coasterRowHtml(c, d); }).join("") + "</div>"
        : '<p class="cqp">None yet. Add one above when you hand a venue its coasters.</p>') +
      '<div class="cqh3">Venues players added (possible new leads) <span class="mono">' + leads.length + "</span></div>" +
      '<p class="cqp">From "Can\'t find your venue? Add it" on the coaster page. Nothing here is ever emailed or sent to cold email. Add it to the picker so players can pick it (it becomes a coaster venue, still no emails), keep it as a possible lead, or mark it not a venue.</p>' +
      (leads.length ? '<div class="cqlist">' + leads.map(function (l) { return leadRowHtml(l, d); }).join("") + "</div>"
        : '<p class="cqp">No player has added a venue yet.</p>') +
      '<div class="cqh3">Players at venues on our list, not on venueplay <span class="mono">' + listed.length + "</span></div>" +
      (listed.length ? '<div class="cqlist">' + listed.map(function (b) { return boardRowHtml(b, d); }).join("") + "</div>"
        : '<p class="cqp">No coaster rounds at venues from our list in the last ' + cqEsc(d.round_days || 30) + " days.</p>") +
      '<div class="cqh3">Venues on venueplay with coaster play <span class="mono">' + venues.length + "</span></div>" +
      (venues.length ? '<div class="cqlist">' + venues.map(function (b) { return boardRowHtml(b, d); }).join("") + "</div>"
        : '<p class="cqp">No coaster rounds at venueplay customers or prospects in the last ' + cqEsc(d.round_days || 30) + " days.</p>");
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
        if (r.status === 404 && !j.error) j.need_migration = 153;   // a Worker without these routes is not switched on either
        if (!r.ok && !j.error && !j.need_migration) j.error = "That did not go through (" + r.status + "). Try again.";
        return j;
      });
    }).catch(function () { return { error: "Could not reach the server. Try again in a minute." }; });
  }

  /* ---- the section ---- */
  var CSS = "#coasterHq{margin-top:28px;font-size:15px}" +
    "#coasterHq .cqh2{font-weight:800;font-size:18px;color:#fff;margin:0 0 12px}" +
    "#coasterHq .cqh3{font-weight:800;font-size:16px;color:#fff;margin:22px 0 10px}" +
    "#coasterHq .cqp,#coasterHq .cqline{font-size:15px;color:var(--muted);line-height:1.5;margin:0 0 12px}" +
    "#coasterHq .cqline{margin:6px 0 0}#coasterHq .cqplay{color:var(--text)}#coasterHq .cqwarn{color:var(--roll)}" +
    "#coasterHq .cqline a{color:var(--text);text-decoration:underline;overflow-wrap:anywhere}" +
    "#coasterHq .cqlist{display:grid;gap:12px}" +
    "#coasterHq .cqtop{display:flex;align-items:center;gap:12px;flex-wrap:wrap}" +
    "#coasterHq .cqname{font-weight:800;font-size:16px;color:#fff;flex:1;min-width:0;overflow-wrap:anywhere}" +
    "#coasterHq .cqtag{font-size:15px;font-weight:700;padding:3px 10px;border-radius:999px;border:1px solid rgba(245,165,36,.45);color:var(--roll);background:rgba(245,165,36,.1)}" +
    "#coasterHq .cqst-customer{border-color:rgba(53,208,127,.45);color:var(--win);background:rgba(53,208,127,.1)}" +
    "#coasterHq .cqnew{border-left:3px solid #E5484D;margin:0 0 12px}#coasterHq .cqnewrow{padding:10px 0;border-top:1px solid rgba(255,255,255,.08)}" +
    "#coasterHq .cqnewrow:first-of-type{border-top:0}#coasterHq .cqname .cqsn{display:inline;font-weight:500}" +
    "#coasterHq .cqst-lead{border-color:rgba(229,72,77,.55);color:#FF8A8E;background:rgba(229,72,77,.14)}" +
    "#coasterHq .cqst-prospect{border-color:rgba(255,31,142,.45);color:var(--pink);background:rgba(255,31,142,.1)}" +
    "#coasterHq .cqlogo{width:48px;height:48px;object-fit:contain;border-radius:8px;background:var(--ink-3)}" +
    "#coasterHq .cqnologo{font-size:15px;color:var(--faint)}" +
    "#coasterHq .cqacts{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}" +
    "#coasterHq .btn,#coasterHq .field label,#coasterHq input{font-size:15px}" +
    "#coasterHq .field label{text-transform:none;letter-spacing:0}" +
    "#coasterHq .cqadd .btn{margin-top:14px}" +
    "#coasterHq .cqmsg{font-size:15px;margin-top:12px;color:var(--roll);line-height:1.5}#coasterHq .cqmsg.ok{color:var(--win)}" +
    "#coasterHq .cqstats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:12px}" +
    "#coasterHq .cqstat{background:var(--ink-3);border-radius:10px;padding:8px 10px;min-width:0}" +
    "#coasterHq .cqstat b{display:block;font-size:18px;color:#fff;overflow-wrap:anywhere}" +
    "#coasterHq .cqk{display:block;font-size:15px;color:var(--faint)}#coasterHq .cqsn{display:block;font-size:15px;color:var(--muted)}" +
    "#coasterHq .cqsales{margin-top:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:15px}" +
    "#coasterHq .cqsales .cqk{flex-basis:100%}#coasterHq .cqsl{flex:1;min-width:0;color:var(--text);overflow-wrap:anywhere}" +
    "#coasterHq .cqnights{margin-top:12px;min-width:0;overflow-wrap:anywhere}#coasterHq .cqnights .cqline{color:var(--text)}" +
    "#coasterHq .mini{font-size:15px}#coasterHq .cqundo{margin-left:6px}" +
    "#coasterHq .cqpack{margin:0 0 12px;border-left:3px solid var(--pink)}#coasterHq .cqpack input{width:100%}" +
    "@media (max-width:560px){#coasterHq .cqacts .btn{flex:1 1 100%}}";
  function mount() {
    if ($("coasterHq")) return $("coasterHq");
    var host = $("paneCoaster"); if (!host) return null;
    var el = doc.createElement("div"); el.id = "coasterHq";
    el.innerHTML = "<style>" + CSS + '</style><div id="cqBody"></div>';
    host.appendChild(el);
    el.addEventListener("click", onClick);
    return el;
  }
  function draw() {
    var body = $("cqBody"); if (!body) return;
    var keep = {};
    ["cqName", "cqSuburb", "cqPostcode"].forEach(function (id) { if ($(id)) keep[id] = $(id).value; });
    var pk = { d: $("cqPackDate") && $("cqPackDate").value, n: $("cqPackN") && $("cqPackN").value };
    body.innerHTML = alertsHtml(S.alerts) + leadsHtml(S.leads) + sectionHtml(S.data);
    if (S.packFor) { if (pk.d && $("cqPackDate")) $("cqPackDate").value = pk.d; if (pk.n && $("cqPackN")) $("cqPackN").value = pk.n; }
    for (var id in keep) if ($(id)) $(id).value = keep[id];
    var f = $("cqLogo");
    if (f) f.addEventListener("change", function () {
      var file = this.files && this.files[0]; S.logo = null;
      if (!file) return;
      if (!/^image\/(png|webp)$/.test(file.type)) { say("Use a PNG or a WebP for the logo."); this.value = ""; return; }
      var rd = new root.FileReader();
      rd.onload = function () { S.logo = String(rd.result || ""); };
      rd.readAsDataURL(file);
    });
  }
  function say(text, good) { S.msg = text || null; var m = $("cqMsg"); if (m) { m.textContent = text || ""; m.className = "cqmsg" + (good ? " ok" : ""); } }
  function load() {
    if (S.loading) return S.loading;
    if (!mount()) return Promise.resolve(null);
    S.loading = Promise.all([post("/admin/coaster/list", {}), post("/admin/coaster/leads", {}), loadAlerts()]).then(function (both) {
      var d = both[0], ld = both[1] || {};
      S.loading = false;
      var el = $("coasterHq");
      if (d._status === 401 || d._status === 403) { if (el) el.hidden = true; return d; }   // not for this HQ role
      if (el) el.hidden = false;
      if (ld._status === 404 && !d.need_migration) { ld = { error: "Coaster leads are not on the Worker yet." }; delete ld.need_migration; }
      S.data = d; S.leads = ld; draw();
      return d;
    });
    return S.loading;
  }
  function find(id) {
    var d = S.data || {}, all = (d.coaster || []).concat(d.leads || []);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  function add(btn) {
    var name = ($("cqName").value || "").trim(), suburb = ($("cqSuburb").value || "").trim(), pc = ($("cqPostcode").value || "").replace(/[^0-9]/g, "");
    if (!name) { say("Enter the venue name."); return null; }
    if (pc.length !== 4) { say("Enter the venue's 4-digit postcode."); return null; }
    var body = { name: name, suburb: suburb, postcode: pc };
    if (S.logo) body.logo = S.logo;
    btn.disabled = true; btn.textContent = "Adding...";
    return post("/admin/coaster/add", body).then(function (j) {
      btn.disabled = false; btn.textContent = "Add coaster venue";
      if (j.error || j.need_migration) { say(j.error || "Coaster venues are not switched on yet."); return j; }
      ["cqName", "cqSuburb", "cqPostcode"].forEach(function (id) { $(id).value = ""; });
      S.logo = null;
      S.msg = j.coaster.name + " is added as a coaster venue. Players can pick it now." + ((j.warnings || []).length ? " " + j.warnings.join(" ") : "");
      return load().then(function () { say(S.msg, !(j.warnings || []).length); return j; });
    });
  }
  function remove(btn, id) {
    var c = find(id); if (!c) return null;
    var what = c.kind === "lead" ? "Coaster players at " + c.name : c.name;
    /* Asked on the page (/app/vp-ask.js), never a native confirm(): a kiosk browser answers those no. */
    var ask = root.vpAsk ? root.vpAsk("Remove " + what + "? Its board and its rounds (first names only) go with it.", { yes: "Remove", no: "Keep it" }) : Promise.resolve(false);
    return Promise.resolve(ask).then(function (yes) {
      if (!yes) return null;
      btn.disabled = true; btn.textContent = "Removing...";
      return post("/admin/coaster/remove", { id: id });
    }).then(function (j) {
      if (!j) return null;
      if (j.error) { btn.disabled = false; btn.textContent = "Remove"; say(j.error); return j; }
      S.msg = what + " is removed." + ((j.warnings || []).length ? " " + j.warnings.join(" ") : "");
      return load().then(function () { say(S.msg, true); return j; });
    });
  }
  var REVIEWED = { list: " is in the picker now. Players can pick it.", keep: " is kept as a possible lead.", dismiss: " is marked not a venue." };
  function review(btn, id, action) {
    var c = find(id); if (!c) return null;
    btn.disabled = true;
    return post("/admin/coaster/review", { id: id, action: action }).then(function (j) {
      btn.disabled = false;
      if (j.error || j.need_migration) { say(j.error || "Coaster venues are not switched on yet."); return j; }
      S.msg = c.name + REVIEWED[action];
      return load().then(function () { say(S.msg, true); return j; });
    });
  }
  function optins(btn, venueId, on) {
    btn.disabled = true;
    return post("/admin/coaster/optins", { venue_id: venueId, on: on }).then(function (j) {
      btn.disabled = false;
      if (j.error || j.need_migration) { say(j.error || "Coaster venues are not switched on yet."); return j; }
      S.msg = on ? "Sign-ups are on. Players there see the venue's own sign-up at the end of a round." : "Sign-ups are off.";
      return load().then(function () { say(S.msg, true); return j; });
    });
  }

  /* COASTERS SENT: one form, at the top of Coaster leads, for whichever place it was pressed on. */
  function lastHowMany() {
    if (S.lastHowMany) return S.lastHowMany;
    var newest = null;
    ((S.leads && S.leads.sent) || []).forEach(function (r) { (r.packs || []).forEach(function (p) { if (!newest || String(p.sent_on) >= String(newest.sent_on)) newest = p; }); });
    return newest ? newest.how_many : "";
  }
  function packFor(board, name) {
    if (!/^([vc]:[0-9a-f-]{36}|l:[1-9][0-9]{0,11})$/i.test(String(board || ""))) return null;
    S.packFor = { board: String(board).toLowerCase(), name: name || "", how_many: lastHowMany() }; S.packMsg = null;
    var go = function () { draw(); var f = $("cqPackForm"); if (f && f.scrollIntoView) f.scrollIntoView({ block: "center" }); var n = $("cqPackN"); if (n && n.focus) n.focus(); };
    if (S.data) { go(); return Promise.resolve(true); }
    return Promise.resolve(load()).then(function () { go(); return true; });
  }
  function packSave(btn) {
    var f = S.packFor; if (!f) return null;
    var n = Number(($("cqPackN") || {}).value), dt = String(($("cqPackDate") || {}).value || "");
    var m = $("cqPackMsg");
    var tell = function (t) { S.packMsg = t; if (m) m.textContent = t; };
    if (!(n >= 1) || Math.floor(n) !== n) { tell("Type how many coasters were sent."); return null; }
    btn.disabled = true; btn.textContent = "Saving...";
    return post("/admin/coaster/pack", { board: f.board, sent_on: dt, how_many: n }).then(function (j) {
      btn.disabled = false; btn.textContent = "Save";
      if (j.error || j.need_migration) { f.sent_on = dt; f.how_many = n; tell(j.error || "Run migration 214 first."); return j; }
      S.lastHowMany = n; S.packFor = null;
      var msg = plural(n, "coaster", "coasters") + " to " + (j.pack.name || f.name || "the venue") + " on " + dayText(j.pack.sent_on) + " saved.";
      return load().then(function () { S.packMsg = msg; draw(); S.packMsg = null; return j; });
    });
  }
  function unpack(btn, id) {
    var ask = root.vpAsk ? root.vpAsk("Take back this coaster pack? Its counts start again from the next pack, if there is one.", { yes: "Take it back", no: "Keep it" }) : Promise.resolve(false);
    return Promise.resolve(ask).then(function (yes) {
      if (!yes) return null;
      btn.disabled = true;
      return post("/admin/coaster/pack", { id: id, undo: true });
    }).then(function (j) {
      if (!j) return null;
      if (j.error) { btn.disabled = false; S.packMsg = j.error; draw(); S.packMsg = null; return j; }
      return load().then(function () { S.packMsg = "The pack is taken back."; draw(); S.packMsg = null; return j; });
    });
  }
  function copyLine(btn, board) {
    var all = ((S.leads && S.leads.sent) || []).concat((S.leads && S.leads.unprompted) || []), r = null;
    for (var i = 0; i < all.length; i++) if (all[i].board === board) r = all[i];
    if (!r || !r.sales_line) return null;
    var done = function () { btn.textContent = "Copied"; };
    try { if (root.navigator && root.navigator.clipboard) return root.navigator.clipboard.writeText(r.sales_line).then(done, function () {}); } catch (e) {}
    return null;
  }
  function onClick(e) {
    var t = e.target && e.target.closest && e.target.closest("button"); if (!t) return;
    if (t.id === "cqAdd") { add(t); return; }
    if (t.id === "cqPackSave") { packSave(t); return; }
    if (t.id === "cqSeen") { seen(t); return; }
    if (t.id === "cqPackCancel") { S.packFor = null; S.packMsg = null; draw(); return; }
    var pkb = t.getAttribute("data-cq-pack");
    if (pkb) { packFor(pkb, t.getAttribute("data-cq-name")); return; }
    var unp = t.getAttribute("data-cq-unpack");
    if (unp) { unpack(t, unp); return; }
    var cp = t.getAttribute("data-cq-copy");
    if (cp) { copyLine(t, cp); return; }
    var rv = t.getAttribute("data-cq-review");
    if (rv) { review(t, t.getAttribute("data-cq-for"), rv); return; }
    var oi = t.getAttribute("data-cq-optins");
    if (oi) { optins(t, t.getAttribute("data-cq-for"), oi === "on"); return; }
    var sw = t.getAttribute("data-cq-switch");
    if (sw) {
      var c = find(sw); if (!c) return;
      /* hq.html's own Set up a prospect form, never a second copy of it. */
      if (typeof root.hqProspectPrefill === "function") root.hqProspectPrefill({ name: c.name, postcode: c.postcode, coaster_id: c.id });
      return;
    }
    var rm = t.getAttribute("data-cq-remove");
    if (rm) remove(t, rm);
  }
  function start() {
    var nav = $("hqNav"); if (!nav) return;
    nav.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("button");
      if (b && b.getAttribute("data-pane") === "coaster") load();
    });
    /* The tab is offered to whoever may see Prospects: vp-prospects-hq.js fires this once its list arrives. */
    doc.addEventListener("vp-prospects", function () {
      var t = $("cqTab"); if (!t) return;
      t.hidden = false;
      loadAlerts();   // the red count belongs on the tab before anybody opens it (and again each time the prospects list reloads)
    });
  }

  root.VPCoaster = { load: load, packFor: packFor,
    _t: { alertsHtml: alertsHtml, loadAlerts: loadAlerts, seen: seen, leadsHtml: leadsHtml, leadCardHtml: leadCardHtml, detailStatsHtml: detailStatsHtml, nightsHtml: nightsHtml, bneClock: bneClock, atLeast: atLeast, packFormHtml: packFormHtml, packSave: packSave, unpack: unpack, dayText: dayText, sectionHtml: sectionHtml, coasterRowHtml: coasterRowHtml, leadRowHtml: leadRowHtml, boardRowHtml: boardRowHtml, S: S, onClick: onClick, mount: mount, add: add, remove: remove, find: find, review: review, optins: optins } };
  if (doc && doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start); else if (doc) start();
})(typeof window !== "undefined" ? window : this);
