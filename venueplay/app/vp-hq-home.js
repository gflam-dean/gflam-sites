/* HQ MENU, OPTION C (Dean, 21 Dec 2026: "GO WITH C"; plan builds/hq-menu-restructure-plan-18nov.md step 2):
   a To do home, one search box, and a bottom bar on phones. NOTHING MOVES: every tab, pane, id and link stays exactly where it is.
   This file only ADDS: a "To do" pane (#paneTodo), a search box (#vphSearch) and a phone bottom bar (#vphBar).

   - To do lists what the tabs already count: it READS the red counts on the tab buttons in #hqNav (quiet, prospects, coaster,
     flagged, cancelled, help desk, billing). It never asks the Worker for a number of its own, so a count here is always the
     number on the tab and the number of rows on that tab's list. A count that has not arrived says "counting"; one the tab
     marks "?" or "N+" keeps that mark; a tab this login may not have (role) or that has not turned itself on is not listed.
   - Search finds, from what HQ already holds: venues by name or screen address, staff logins by name, a ticket by number, and
     hands any other words (a name, an email, a mobile) to the help desk's own search box. No contact email or mobile is read
     from the database here (tools/test-hq-menu.js section 7 stands).
   - The bottom bar (phones only, 640px and under): To do, Venues, Sales, Support, Reporting. A section button is a click on the
     section button vp-hq-menu.js already draws, so there is one way into a section, not two. It hides while a box has focus
     so it never covers the keyboard or what is being typed.
   - HQ opens on All venues as before. HOME_FIRST (below) opens it on To do instead, and the To do pane has a tick to choose
     either way for this browser. */
(function (root) {
  "use strict";
  var HOME_FIRST = false;          // the one switch for the landing screen when this browser has not chosen
  var KEY = "vp_hq_open_on";
  var TEXTY = ["text", "search", "email", "tel", "number", "date", "datetime-local", "time", "month", "week", "password", "url"];

  /* THE ONE TABLE of what To do lists: the tab whose count it reads, what the count is of, and the section it sits in. */
  var ITEMS = [
    { pane: "helpdesk",  words: "help desk tickets waiting",             group: "Support" },
    { pane: "prospects", words: "prospects to follow up",                group: "Sales" },
    { pane: "flagged",   words: "flagged sign-ups to check",             group: "Sales" },
    { pane: "coaster",   words: "new coaster play alerts",               group: "Sales" },
    { pane: "cancelled", words: "cancelled venues to chase",             group: "Sales" },
    { pane: "quiet",     words: "quiet venues to chase",                 group: "Venues", needsBilling: true },
    { pane: "billing",   words: "group nights not marked billed",        group: "Reporting", needsBilling: true }
  ];
  var BAR = [
    { id: "todo", label: "To do" }, { id: "venues", label: "Venues" }, { id: "sales", label: "Sales" },
    { id: "support", label: "Support" }, { id: "reporting", label: "Reporting" }
  ];

  function norm(s) { return String(s == null ? "" : s).toLowerCase().replace(/\s+/g, " ").trim(); }
  /* A tab's count as the tab shows it: {n, mark, urgent}. mark "" | "+" | "?"; null when the tab has not reported.
     Two kinds of badge exist in HQ: .tabcount (setTabBadge and the prospects and coaster scripts) and the help desk's own
     #hdBadge ("N" or "N (M urgent)", hidden and EMPTY until /admin/help/count first answers, and left empty if it fails, so
     an empty #hdBadge is "not known yet", never zero; a known zero is the text "0"). */
  function readCount(btn) {
    var q = btn && btn.querySelector ? btn : null; if (!q) return null;
    var sp = q.querySelector(".tabcount"), desk = false;
    if (!sp) { sp = q.querySelector("#hdBadge"); desk = !!sp; }
    if (!sp) return null;
    var t = String(sp.textContent).trim();
    if (desk) {
      var d = /^(\d+)(?: \((\d+) urgent\))?$/.exec(t);
      return d ? { n: parseInt(d[1], 10), mark: "", urgent: d[2] ? parseInt(d[2], 10) : 0 } : null;
    }
    if (sp.hasAttribute("hidden") && (t === "" || t === "0")) return { n: 0, mark: "" };
    if (t === "?") return { n: 0, mark: "?" };
    var m = /^(\d+)(\+?)$/.exec(t);
    if (!m) return { n: 0, mark: "" };
    return { n: parseInt(m[1], 10), mark: m[2] };
  }
  /* What To do shows, from the tab buttons: pure, so the test runs it. Rows are the tabs on offer; a count that has not arrived
     shows "..."; "?" and "N+" are kept; a zero row is dimmed. The line under says what is true of ALL of them, never "clear"
     while any count is still coming or unknown. */
  function model(getBtn, isOffered, opts) {
    opts = opts || {};
    var canBill = opts.canBilling !== false, settled = opts.settled !== false;
    var rows = [], counting = 0, waiting = 0;
    ITEMS.forEach(function (it) {
      if (it.needsBilling && !canBill) return;   // Quiet and Billing are only counted for owner and accounts: not listed for staff
      var b = getBtn(it.pane); if (!isOffered(b)) return;
      var c = readCount(b);
      rows.push({ pane: it.pane, words: it.words, group: it.group, known: !!c, urgent: c && c.urgent ? c.urgent : 0,
        shown: c ? (c.mark === "?" ? "?" : String(c.n) + c.mark) : "\u2026", zero: !!(c && !c.mark && c.n === 0) });
      if (!c) counting++; else if (c.mark === "?" || c.n > 0) waiting++;
    });
    if (!settled) counting++;   // Prospects and Coaster are not on offer until the prospects list answers: not "clear" yet
    var say = !rows.length ? "Nothing to list yet." : counting ? "Counting\u2026 numbers appear as each list answers." : waiting ? "" : "Nothing waiting. Every list is clear.";
    return { rows: rows, say: say };
  }
  /* The search: venues = [{id,name,slug}], logins = [{label,role}]. Pure, so the test runs it. */
  function find(q, venues, logins) {
    q = norm(q);
    var out = { venues: [], logins: [], ticket: null, text: q };
    if (!q) return out;
    (venues || []).forEach(function (v) {
      if (out.venues.length >= 8) return;
      if (norm(v.name).indexOf(q) >= 0 || norm(v.slug).indexOf(q) >= 0) out.venues.push(v);
    });
    (logins || []).forEach(function (a) {
      if (out.logins.length >= 5) return;
      if (norm(a.label).indexOf(q) >= 0) out.logins.push(a);
    });
    var m = /^#?(\d{1,7})$/.exec(q);
    if (m) out.ticket = m[1];
    return out;
  }

  function create(doc, win) {
    var pane = doc.getElementById("paneTodo"), box = doc.getElementById("vphSearch"), res = doc.getElementById("vphResults"),
        nav = doc.getElementById("hqNav"), groups = doc.getElementById("hqGroups"), bar = doc.getElementById("vphBar");
    if (!pane || !nav) return null;
    var onTodo = false, hq = function () { return win.hqHome || null; };

    function store(k, v) { try { if (v === undefined) return win.localStorage.getItem(k); win.localStorage.setItem(k, v); } catch (e) {} return null; }
    function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function tabBtn(p) { return nav.querySelector('button[data-pane="' + p + '"]'); }
    function offered(b) { return !!b && !b.hasAttribute("hidden") && !(b.style && b.style.display === "none"); }

    function drawTodo() {
      var list = pane.querySelector("#vphList"); if (!list) return;
      list.textContent = "";
      var h0 = hq(), m = model(tabBtn, offered, { canBilling: h0 && h0.canBilling ? h0.canBilling() : true, settled: h0 && h0.settled ? h0.settled() : true });
      m.rows.forEach(function (it) {
        var row = el("button", "vph-row");
        row.setAttribute("type", "button"); row.setAttribute("data-todo", it.pane);
        row.appendChild(el("span", "vph-n", it.shown));
        var w = el("span", "vph-w"); w.appendChild(el("b", "", it.words)); w.appendChild(el("i", "", it.group + (it.urgent ? ", " + it.urgent + " urgent" : ""))); row.appendChild(w);
        row.appendChild(el("span", "vph-go", "Open"));
        if (it.zero) row.classList.add("vph-zero");
        list.appendChild(row);
      });
      var say = pane.querySelector("#vphSay");
      if (say) say.textContent = m.say;
    }
    function open(p) {
      var b = tabBtn(p);
      if (b && offered(b)) b.click();   // a tab not on offer is never forced open (goPane would blank the page for a pane it does not know)
    }
    function sync(p) {
      onTodo = (p === "todo");
      doc.body.classList.toggle("vph-todo", onTodo);
      if (onTodo) drawTodo();
      drawBar();
    }
    function goTodo() { var h = hq(); if (h && h.go) h.go("todo"); }

    pane.addEventListener("click", function (e) {
      var r = e.target.closest && e.target.closest("button[data-todo]");
      if (r) open(r.getAttribute("data-todo"));
    });
    var tick = pane.querySelector("#vphOpenOn");
    if (tick) {
      tick.checked = (store(KEY) || (HOME_FIRST ? "todo" : "venues")) === "todo";
      tick.addEventListener("change", function () { store(KEY, tick.checked ? "todo" : "venues"); });
    }
    if (win.MutationObserver) {
      try { new win.MutationObserver(function () { if (onTodo) drawTodo(); drawBar(); })
        .observe(nav, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden", "style"] }); } catch (e) {}
    }

    /* ---- search ---- */
    function row(label, sub, fn) {
      var b = el("button", "vph-hit"); b.setAttribute("type", "button");
      b.appendChild(el("b", "", label)); if (sub) b.appendChild(el("i", "", sub));
      b.addEventListener("click", function () { fn(); clearSearch(); });
      return b;
    }
    function clearSearch() { if (box) box.value = ""; if (res) { res.textContent = ""; res.classList.add("hidden"); } }
    function drawResults() {
      if (!box || !res) return;
      var h = hq(), r = find(box.value, h && h.venues ? h.venues() : [], h && h.logins ? h.logins() : []);
      res.textContent = "";
      if (!r.text) { res.classList.add("hidden"); return; }
      res.classList.remove("hidden");
      r.venues.forEach(function (v) { res.appendChild(row(v.name || "(no name)", "Venue", function () { if (h && h.openVenue) h.openVenue(v.id); })); });
      r.logins.forEach(function (a) { res.appendChild(row(a.label, "Staff login" + (a.role ? ", " + a.role : ""), function () { open("team"); })); });
      if (r.ticket) res.appendChild(row("Ticket " + r.ticket, "Help desk", function () {
        /* ONE open: the help desk's own openHash clicks its tab and opens the ticket. Setting the address as well would open it twice. */
        if (win.VPHelpdesk && win.VPHelpdesk.openHash) win.VPHelpdesk.openHash("#help-" + r.ticket);
      }));
      /* A name, an email or a mobile: the help desk's own search finds those on a ticket. */
      res.appendChild(row("Search the help desk for “" + box.value.trim() + "”", "Name, email, mobile or subject", function () {
        open("helpdesk");
        var q = null, tries = 0, text = box.value.trim();
        (function put() {
          q = doc.getElementById("hdfQ");
          if (q) { q.value = text; var ev = doc.createEvent ? doc.createEvent("Event") : null; if (ev) { ev.initEvent("input", true, true); q.dispatchEvent(ev); } return; }
          if (tries++ < 20) win.setTimeout(put, 250);
        })();
      }));
      if (!r.venues.length && !r.logins.length) {
        var n = el("div", "vph-none", "No venue or staff login by that name."); res.insertBefore(n, res.firstChild);
      }
    }
    if (box) {
      box.addEventListener("input", drawResults);
      box.addEventListener("keydown", function (e) { if (e.key === "Escape") clearSearch(); });
    }

    /* ---- bottom bar ---- */
    function drawBar() {
      if (!bar) return;
      var cur = onTodo ? "todo" : (groups && groups.querySelector("button[data-group].on") ? groups.querySelector("button[data-group].on").getAttribute("data-group") : "");
      Array.prototype.forEach.call(bar.querySelectorAll("button[data-bar]"), function (b) {
        var id = b.getAttribute("data-bar"), on = id === cur;
        b.classList.toggle("on", on);
        if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
        var sp = b.querySelector(".hdbadge"), src = groups && groups.querySelector('button[data-group="' + id + '"] .hdbadge');
        if (sp && id !== "todo") {
          var t = src && !src.hasAttribute("hidden") ? String(src.textContent).trim() : "";
          sp.textContent = t; if (t) sp.removeAttribute("hidden"); else sp.setAttribute("hidden", "");
        }
      });
    }
    if (bar) {
      BAR.forEach(function (x) {
        var b = el("button", "", x.label); b.setAttribute("type", "button"); b.setAttribute("data-bar", x.id);
        var sp = el("span", "hdbadge"); sp.setAttribute("hidden", ""); b.appendChild(sp);
        bar.appendChild(b);
      });
      bar.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("button[data-bar]"); if (!b) return;
        var id = b.getAttribute("data-bar");
        if (id === "todo") { goTodo(); return; }
        var g = groups && groups.querySelector('button[data-group="' + id + '"]');
        if (g) g.click();
        else if (win.VPHQMenu && win.VPHQMenu.openGroup) win.VPHQMenu.openGroup(id);
        try { win.scrollTo(0, 0); } catch (x) {}
      });
      if (groups && win.MutationObserver) {
        try { new win.MutationObserver(drawBar).observe(groups, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden"] }); } catch (e) {}
      }
      /* Never cover the keyboard or the box being typed in. */
      doc.addEventListener("focusin", function (e) {
        var t = e.target && e.target.tagName, ty = String((e.target && e.target.type) || "text").toLowerCase();
        /* only what raises a keyboard: text-like boxes, a text area, a select (a tick or a radio does not) */
        if (t === "TEXTAREA" || t === "SELECT" || (t === "INPUT" && TEXTY.indexOf(ty) >= 0)) doc.body.classList.add("vph-kb");
      });
      doc.addEventListener("focusout", function () { doc.body.classList.remove("vph-kb"); });
    }
    /* The To do button in the section row (every width). */
    if (groups) {
      var tb = el("button", "", "To do"); tb.setAttribute("type", "button"); tb.setAttribute("data-home", "todo"); tb.setAttribute("id", "vphTodoBtn");
      groups.insertBefore(tb, groups.firstChild);
      tb.addEventListener("click", goTodo);
    }
    drawTodo(); drawBar();
    return { sync: sync, drawTodo: drawTodo, find: find, landing: function () { return store(KEY) || (HOME_FIRST ? "todo" : "venues"); } };
  }

  var live = null;
  function start(doc, win) {
    doc = doc || root.document; win = win || root;
    live = create(doc, win);
    return live;
  }
  root.VPHQHome = {
    ITEMS: ITEMS, BAR: BAR, readCount: readCount, model: model, find: find, create: create, start: start,
    sync: function (p) { if (live) live.sync(p); },
    landing: function () { return live ? live.landing() : "venues"; }
  };
  if (root.document && root.document.getElementById && root.document.getElementById("paneTodo")) start();
})(typeof window !== "undefined" ? window : this);
