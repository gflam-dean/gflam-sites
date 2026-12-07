/* ============================================================================
   HQ > SUPPORT > WHAT'S NEW (Jobs row 343; Dean, INBOX 177.3 and 180). Loaded by app/hq.html with one line; started by
   VPWhatsNewHQ.init({ post, fetch }) with hq.html's own workerPost, so this file has no login of its own.

   Every new thing the builders listed in /app/whats-new.json, grouped by game in the house order (trivia, musical bingo,
   bingo, raffles, members draws), with Dean's words if he has saved any (vp_whats_new, migration 255, through the billing
   Worker's POST /admin/whats-new). For each: the heading and the words to edit, Save words, Approve, and Take back.
     Approve:   venues see it in their account's What's new list at once, and it pops up ONCE at each host's next sign-in
                (venueplay/app/vp-whatsnew.js has those rules). Approving is the only thing that lets a venue see it.
     Save:      keeps the words; an approved item stays approved (a typo fix never pops it up again).
     Take back: venues stop seeing it.
   Saving is owner or accounts only (the Worker decides; this page only greys the buttons). Nothing reaches a venue while
   the Worker's WHATS_NEW is off, and the page says so at the top.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  var H = { post: null, fetch: null };
  var S = { cat: null, rows: [], info: {}, loaded: false, loading: false };
  var GAMES = [["trivia", "Trivia"], ["musical", "Musical bingo"], ["bingo", "Bingo"], ["raffle", "Raffles"], ["members", "Members draws"]];
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function $(id) { return doc.getElementById(id); }
  function dayWords(iso) {
    var t = /T/.test(String(iso || "")) ? Date.parse(iso) : NaN;   // a moment is dated in Brisbane (UTC+10 all year)
    if (isFinite(t)) iso = new Date(t + 10 * 3600 * 1000).toISOString();
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? (+m[3]) + " " + MON[+m[2] - 1] + " " + m[1] : ""; }

  /* ---- pure: no page, no network (tools/test-whats-new.js runs these) ---- */
  /* One entry per item: the builders' draft, Dean's saved words over it, and its state. Stored rows the list no longer
     names are kept (Dean saved or approved them). */
  function merged(cat, rows) {
    var out = [], seen = {};
    var stored = {}; (Array.isArray(rows) ? rows : []).forEach(function (r) { if (r && r.id) stored[r.id] = r; });
    ((cat && Array.isArray(cat.items)) ? cat.items : []).forEach(function (c) {
      if (!c || !c.id || seen[c.id]) return; seen[c.id] = 1;
      var r = stored[c.id];
      out.push({ id: c.id, game: (r && r.game) || c.game, shipped: c.shipped || (r && r.shipped) || "",
                 title: r ? r.title : (c.title || ""), body: r ? (r.body || "") : (c.body || ""),
                 saved: !!r, approved_at: (r && r.approved_at) || null, approved_by: (r && r.approved_by) || "",
                 updated_by: (r && r.updated_by) || "" });
    });
    Object.keys(stored).forEach(function (id) {
      if (seen[id]) return; var r = stored[id];
      out.push({ id: id, game: r.game, shipped: r.shipped || "", title: r.title || "", body: r.body || "", saved: true,
                 approved_at: r.approved_at || null, approved_by: r.approved_by || "", updated_by: r.updated_by || "", gone: true });
    });
    return out;
  }
  /* In the house game order; inside a game, waiting for approval first, then newest shipped. */
  function grouped(list) {
    var out = [];
    GAMES.forEach(function (g) {
      var mine = list.filter(function (it) { return it.game === g[0]; });
      mine.sort(function (a, b) {
        if (!a.approved_at !== !b.approved_at) return a.approved_at ? 1 : -1;
        return String(b.shipped || "").localeCompare(String(a.shipped || ""));
      });
      if (mine.length) out.push({ game: g[0], name: g[1], items: mine });
    });
    return out;
  }
  function stateWords(it) {
    if (it.approved_at) return "Approved " + dayWords(it.approved_at) + (it.approved_by ? " by " + it.approved_by : "") + ". Venues see it.";
    return it.saved ? "Not approved. Your words are saved; no venue sees it." : "Not approved. Draft words; no venue sees it.";
  }

  /* ---- the page ---- */
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function shell() {
    var pane = $("paneWhatsnew"); if (!pane || pane.getAttribute("data-built")) return;
    pane.setAttribute("data-built", "1");
    var head = el("div", "lblk", "What's new, by game"); pane.appendChild(head);
    var top = el("div", "panel pad"); top.id = "wnTop"; pane.appendChild(top);
    var list = el("div", ""); list.id = "wnList"; pane.appendChild(list);
  }
  function paintTop() {
    var top = $("wnTop"); if (!top) return;
    while (top.firstChild) top.removeChild(top.firstChild);
    top.appendChild(el("p", "note", "New game features ship switched off. Edit the words, then tap Approve: the venue's What's new list shows it at once, and it pops up once on the host console at each host's next sign-in (never mid-game, never to a venue already using it, at most once a week). No long dashes, lowercase venueplay, never Gflam."));
    var i = S.info || {};
    if (i.missing) { var m = el("p", "note", i.note || "Migration 255 is not run yet, so nothing can be saved or approved."); m.style.color = "var(--gold)"; top.appendChild(m); }
    var sw = el("p", "note", i.venues_see ? "Venues can see approved items now (WHATS_NEW is on)." : "Switched off: no venue sees anything yet, approved or not. Turning it on is the billing Worker's WHATS_NEW setting.");
    sw.id = "wnSwitch"; if (!i.venues_see) sw.style.color = "var(--gold)"; top.appendChild(sw);
    if (!i.can_edit) top.appendChild(el("p", "note", "Only an owner or accounts login can change these."));
    var msg = el("p", "note", ""); msg.id = "wnMsg"; msg.setAttribute("role", "status"); top.appendChild(msg);
  }
  function say(t) { var m = $("wnMsg"); if (m) m.textContent = t || ""; }
  function paintList() {
    var box = $("wnList"); if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    var groups = grouped(merged(S.cat, S.rows));
    if (!groups.length) { box.appendChild(el("p", "note", "Nothing listed yet. Each release adds its new game features to /app/whats-new.json.")); return; }
    var can = !!(S.info && S.info.can_edit) && !(S.info && S.info.missing);
    groups.forEach(function (g) {
      box.appendChild(el("div", "lblk", g.name));
      g.items.forEach(function (it) {
        var card = el("div", "panel pad"); card.setAttribute("data-wn", it.id); card.style.marginBottom = "12px";
        var t = doc.createElement("input"); t.type = "text"; t.maxLength = 80; t.value = it.title; t.setAttribute("aria-label", "Heading"); t.setAttribute("data-wnf", "title"); t.style.cssText = "width:100%;margin:0 0 6px";
        var b = doc.createElement("textarea"); b.maxLength = 400; b.rows = 3; b.value = it.body; b.setAttribute("aria-label", "Words"); b.setAttribute("data-wnf", "body"); b.style.cssText = "width:100%;margin:0 0 6px";
        if (!can) { t.disabled = true; b.disabled = true; }
        card.appendChild(t); card.appendChild(b);
        var st = el("div", "note", stateWords(it) + (it.gone ? " (No longer in the builders' list.)" : "")); st.setAttribute("data-wnstate", "1"); st.style.margin = "0 0 10px";
        card.appendChild(st);
        var row = el("div", ""); row.style.cssText = "display:flex;gap:8px;flex-wrap:wrap";
        var save = el("button", "btn ghost", "Save words"); save.type = "button"; save.setAttribute("data-wnact", "save");
        var ok = el("button", "btn pink", it.approved_at ? "Approved" : "Approve"); ok.type = "button"; ok.setAttribute("data-wnact", "approve");
        var back = el("button", "btn ghost", "Take back"); back.type = "button"; back.setAttribute("data-wnact", "withdraw");
        if (!can) { save.disabled = true; ok.disabled = true; back.disabled = true; }
        if (it.approved_at) ok.disabled = true; else back.disabled = true;
        [save, ok, back].forEach(function (btn) {
          row.appendChild(btn);
          btn.addEventListener("click", function () { act(btn.getAttribute("data-wnact"), it, t.value, b.value, [save, ok, back]); });
        });
        card.appendChild(row);
        box.appendChild(card);
      });
    });
  }
  function act(action, it, title, body, btns) {
    if (!H.post) return Promise.resolve(null);
    btns.forEach(function (x) { x.disabled = true; });
    say(action === "approve" ? "Approving..." : action === "withdraw" ? "Taking it back..." : "Saving...");
    return Promise.resolve(H.post("/admin/whats-new", { action: action, id: it.id, game: it.game, title: title, body: body, shipped: it.shipped || "" }))
      .then(function (r) {
        if (!r || r.error || !r.row) { say((r && r.error) || "That did not save. Please try again."); unlock(it, btns); return r; }
        var i = -1; S.rows.forEach(function (x, n) { if (x.id === r.row.id) i = n; });
        if (i >= 0) S.rows[i] = r.row; else S.rows.push(r.row);
        if (typeof r.venues_see === "boolean") S.info.venues_see = r.venues_see;
        paintTop(); paintList();
        say(action === "approve" ? "Approved: " + r.row.title : action === "withdraw" ? "Taken back: " + r.row.title : "Saved: " + r.row.title);
        return r;
      }, function () { say("That did not save. Please try again."); unlock(it, btns); return null; });
  }
  /* A refused or failed save leaves the card as Dean typed it: only the buttons come back. */
  function unlock(it, btns) {
    btns[0].disabled = false;                       // Save words
    btns[1].disabled = !!it.approved_at;            // Approve
    btns[2].disabled = !it.approved_at;             // Take back
  }
  function load() {
    if (S.loading) return Promise.resolve(null);
    S.loading = true;
    var f = H.fetch || (root.fetch && root.fetch.bind(root));
    var cat = f ? Promise.resolve(f("/app/whats-new.json", { cache: "no-store" })).then(function (r) { return (r && r.ok) ? r.json() : null; }).catch(function () { return null; }) : Promise.resolve(null);
    var rows = H.post ? Promise.resolve(H.post("/admin/whats-new", { action: "list" })).catch(function () { return null; }) : Promise.resolve(null);
    return Promise.all([cat, rows]).then(function (got) {
      S.loading = false;
      S.cat = got[0];
      var r = got[1];
      if (!r || r.error) { S.rows = []; S.info = { can_edit: false, failed: true }; paintTop(); say((r && r.error) || "Could not read What's new just now. Please try again."); paintList(); return null; }
      S.rows = Array.isArray(r.rows) ? r.rows : [];
      S.info = { venues_see: !!r.venues_see, can_edit: !!r.can_edit, missing: !!r.missing, note: r.note || "" };
      S.loaded = true;
      paintTop(); paintList();
      if (!S.cat) say("The builders' list did not load. Only saved items are shown.");
      return r;
    });
  }

  var api = {
    init: function (h) { H.post = h.post; if (h.fetch) H.fetch = h.fetch; if (h.doc) doc = h.doc; return api; },
    open: function () { shell(); if (!S.loaded) return load(); return Promise.resolve(null); },
    reload: function () { S.loaded = false; return load(); },
    merged: merged, grouped: grouped, stateWords: stateWords,
    _state: function () { return S; }
  };
  root.VPWhatsNewHQ = api;
})(typeof window !== "undefined" ? window : this);
