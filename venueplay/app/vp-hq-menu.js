/* HQ MENU, STEP 1: Venues / Sales / Support / Reporting (Dean, 29 Oct 2026: "the screen is getting a little bit too much";
   design reports/hq-menu-18nov, 18 Nov 2026). Started from fix/hq-menu-restructure (5 Nov), copied, not rebased.

   HQ had fifteen tabs in one row. This puts them under four sections, each with its own row of tabs underneath.
   NOTHING IS REMOVED: every tab is still the same <button data-pane> inside #hqNav, so hq.html's goPane, the count
   badges, vp-helpdesk-hq.js (which adds its own button later) and every other tab script keep working. This file only
   decides which of those buttons are on show and in what order, from ONE table (GROUPS below). Tab names live on the
   buttons in hq.html, once; section names live here, once.

   - A pane this table does not know is always shown, so a tab added later is never lost; it just has no section yet.
   - Cancelled is in two sections (Venues and Sales): one button, shown in both, because it is the same list.
   - Opening any pane, by a click, by hq.html's goPane or by a link (#billing, #helpdesk, #help-12), moves the menu to
     that pane's section, so the highlighted section and tab always say where you are.
   - A section's red count adds up the counts its tabs already show, only the ones the design names (counts below).
   - If this file never loads, #hqNav still shows every tab, as before. */
(function (root) {
  "use strict";

  /* THE ONE TABLE. panes: the tabs, in the order they show. counts: the tabs whose red count adds up on the section.
     Journey is listed so it slots into Sales the day its tab lands; until then there is no button and nothing shows.
     The flagged tab is in Sales (design question 2, suggested yes): on live it is mostly sign-ups to check.
     Hosts (the host plan, vp-hosts-hq.js) is in Sales: it adds its own hidden button, shown only while the plan is on. */
  var GROUPS = [
    { id: "venues",    label: "Venues",    panes: ["venues", "live", "quiet", "groups", "screens", "cancelled"],
      counts: ["quiet"] },
    { id: "sales",     label: "Sales",     panes: ["prospects", "coaster", "hosts", "journey", "flagged", "subscribers", "cancelled"],
      counts: ["prospects", "coaster", "flagged", "cancelled"] },   // coaster: new coaster play alerts (Dean, 11 Dec 2026)
    { id: "support",   label: "Support",   panes: ["helpdesk", "feedback", "whatsnew", "privacy", "team"],
      counts: ["helpdesk"] },
    /* Reporting counts the Billing tab: group nights over plan, to check against invoices (the design's step 2 item; HQ review 14 Dec 2026,
       fault 2). hq.html sets that count (loadGroupUnbilledBadge) for owner and accounts only, and only when the game
       Worker read every night, so it is never a short number. */
    { id: "reporting", label: "Reporting", panes: ["billing", "usage", "reports", "insights", "audit"],
      counts: ["billing"] }
  ];

  function groupsOf(pane) {
    var out = [];
    GROUPS.forEach(function (g) { if (g.panes.indexOf(pane) >= 0) out.push(g.id); });
    return out;
  }
  function groupById(id) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].id === id) return GROUPS[i]; return null; }

  /* A link: "#billing" is the Billing pane, "#sales" is the Sales section (its first tab that is on show). "#helpdesk" and
     "#help-12" belong to vp-helpdesk-hq.js, which opens them itself; they are NOT routed here so nothing opens twice. */
  function parseHash(h) {
    h = String(h || "").replace(/^#/, "").toLowerCase();
    if (!h || h === "helpdesk" || /^help-\d+$/.test(h)) return null;
    var all = {};
    GROUPS.forEach(function (g) { g.panes.forEach(function (p) { all[p] = true; }); });
    if (all[h]) return { pane: h };
    if (groupById(h)) return { group: h };
    return null;
  }

  function create(doc, win) {
    var nav = doc.getElementById("hqNav"), bar = doc.getElementById("hqGroups");
    if (!nav || !bar) return null;
    var cur = "venues", lastIn = {}, gbtn = {};

    function panes() { return Array.prototype.slice.call(nav.querySelectorAll("button[data-pane]")); }
    /* A tab this admin may not have (role) or that its own script has not turned on yet (hidden) is not on offer. */
    function offered(b) { return !b.hasAttribute("hidden") && !(b.style && b.style.display === "none"); }
    function firstOffered(gid) {
      var g = groupById(gid), bs = panes();
      for (var i = 0; i < g.panes.length; i++) for (var j = 0; j < bs.length; j++)
        if (bs[j].getAttribute("data-pane") === g.panes[i] && offered(bs[j])) return bs[j];
      return null;
    }
    /* Row 949-shoulds (review 949-final2 S-C, 29 Nov 2026): a tab count can be a floor ("3+": some venues could not be
       checked) or unknown ("?"). The section keeps that mark instead of dropping it: "3+" or "?" stays "3+" or "?" up top,
       so a count outage never reads as nothing to do on the phone's menu. Only a number, "N+" or "?" is read; anything
       else on a badge adds nothing, so no stray word can reach the section. */
    function badgeSum(gid) {
      var n = 0, floor = false, g = groupById(gid);
      panes().forEach(function (b) {
        if (g.counts.indexOf(b.getAttribute("data-pane")) < 0 || !offered(b)) return;
        var sp = b.querySelector(".hdbadge");
        if (!sp || sp.hasAttribute("hidden")) return;
        var t = String(sp.textContent).trim(), m = /^(\d+)(\+?)$/.exec(t);
        if (t === "?") { floor = true; return; }
        if (!m) return;
        var k = parseInt(m[1], 10);
        if (k > 0) { n += k; if (m[2]) floor = true; }
      });
      return { n: n, floor: floor };
    }
    /* Row 237 (HQ count flicker, fault 15, Dec 2026): a section whose red count adds up several tabs (Sales: Prospects, Coaster,
       Flagged, Cancelled) used to paint each tab's number the moment it arrived, so the section read 2, then 5, then 9 over the
       first seconds after sign-in. hq.html now says "hold" when it starts counting (hold(["prospects"]): the Prospects tab is not
       on offer until its list is known, so the menu cannot see it coming) and "known" when that list is in. While held, a
       section of more than one counted tab says nothing until every counted tab on offer has reported (its .tabcount span
       exists, even at 0) and nothing named in hold() is still awaited, or until 8 s have passed (a count that never answers must
       not hide the others). A section with one counted tab (Venues, Support) has nothing to add up and is never held. */
    var held = false, waiting = {}, holdTimer = null;
    function settleHold() { held = false; waiting = {}; refresh(); }
    function stillCounting(g) {
      if (!held || g.counts.length < 2) return false;
      var bs = panes();
      for (var i = 0; i < g.counts.length; i++) {
        if (waiting[g.counts[i]]) return true;
        for (var j = 0; j < bs.length; j++)
          if (bs[j].getAttribute("data-pane") === g.counts[i] && offered(bs[j]) && !bs[j].querySelector(".tabcount")) return true;
      }
      return false;
    }
    function hold(list) {
      held = true; waiting = {};
      (list || []).forEach(function (p) { waiting[p] = true; });
      var w = (win && win.setTimeout) ? win : root;
      if (holdTimer && w.clearTimeout) w.clearTimeout(holdTimer);
      if (w.setTimeout) holdTimer = w.setTimeout(settleHold, 8000);
      refresh();
    }
    function known(pane) { delete waiting[pane]; refresh(); }
    function badgeText(x) { return x.n > 99 ? "99+" : x.n ? String(x.n) + (x.floor ? "+" : "") : (x.floor ? "?" : ""); }
    function refresh() {
      var g = groupById(cur);
      panes().forEach(function (b) {
        var p = b.getAttribute("data-pane"), gs = groupsOf(p);
        var show = gs.length === 0 || gs.indexOf(cur) >= 0;
        b.classList.toggle("vpm-off", !show);
        /* The order the design gives, without moving a button: #hqNav is a flex row. A tab no section knows goes last. */
        var at = g.panes.indexOf(p), want = String(at >= 0 ? at : 99);
        if (b.style && b.style.order !== want) b.style.order = want;
      });
      GROUPS.forEach(function (x) {
        var gb = gbtn[x.id]; if (!gb) return;
        gb.classList.toggle("on", x.id === cur);
        gb.classList.toggle("vpm-off", !firstOffered(x.id));
        var sp = gb.querySelector(".hdbadge");
        if (stillCounting(x)) return;   // row 237: leave the section as it is (empty) until every tab in it has reported
        var txt = badgeText(badgeSum(x.id));
        if (sp && sp.textContent !== txt) sp.textContent = txt;
        if (sp) { if (txt) sp.removeAttribute("hidden"); else if (!sp.hasAttribute("hidden")) sp.setAttribute("hidden", ""); }
      });
      /* Round 2 (review SHOULD 1): once nothing is awaited and no section is still counting, the hold is over: stop the 8 s timer. */
      if (held && !Object.keys(waiting).length && !GROUPS.some(stillCounting)) {
        held = false;
        var w = (win && win.clearTimeout) ? win : root;
        if (holdTimer && w.clearTimeout) w.clearTimeout(holdTimer);
        holdTimer = null;
      }
    }
    /* The menu follows the pane. If the pane is in the section already showing, stay put (Cancelled is in two). */
    function sync(pane) {
      var gs = groupsOf(pane);
      if (gs.length && gs.indexOf(cur) < 0) cur = gs[0];
      if (gs.length) lastIn[cur] = pane;
      refresh();
    }
    function openGroup(gid) {
      if (!groupById(gid)) return;
      cur = gid; refresh();
      var want = lastIn[gid], target = null;
      panes().forEach(function (b) { if (b.getAttribute("data-pane") === want && offered(b)) target = b; });
      if (!target) target = firstOffered(gid);
      if (target) target.click();
    }
    function route(hash) {
      var r = parseHash(hash); if (!r) return false;
      if (r.group) { openGroup(r.group); return true; }
      var gs = groupsOf(r.pane), b = null;
      panes().forEach(function (x) { if (x.getAttribute("data-pane") === r.pane && offered(x)) b = x; });
      if (!b) return false;
      if (gs.indexOf(cur) < 0) { cur = gs[0]; }
      b.click(); return true;
    }

    /* The section buttons go before whatever the row already holds (the Show test venues switch stays at its right). */
    var tail = bar.firstChild || null;
    GROUPS.forEach(function (g) {
      var b = doc.createElement("button");
      b.setAttribute("type", "button"); b.setAttribute("data-group", g.id);
      b.appendChild(doc.createTextNode(g.label));
      var sp = doc.createElement("span"); sp.className = "hdbadge tabcount"; sp.setAttribute("hidden", ""); b.appendChild(sp);
      gbtn[g.id] = b; bar.insertBefore(b, tail);
    });
    bar.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("button"); if (!b) return;
      var gid = b.getAttribute("data-group"); if (gid) openGroup(gid);
    });
    nav.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("button"); if (!b) return;
      var p = b.getAttribute("data-pane"); if (p) sync(p);
    });
    if (win && typeof win.MutationObserver === "function") {
      try { new win.MutationObserver(function () { refresh(); }).observe(nav, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden", "style"] }); } catch (e) {}
    }
    refresh();
    return { sync: sync, refresh: refresh, openGroup: openGroup, route: route, hold: hold, known: known, current: function () { return cur; } };
  }

  var live = null;
  function start(doc, win) {
    doc = doc || root.document; win = win || root;
    live = create(doc, win);
    if (live && win.addEventListener) {
      win.addEventListener("hashchange", function () { live.route(win.location && win.location.hash); });
      /* A link on load: wait until HQ has signed in and shown #app, and until the tab it names is on offer (Prospects turns
         itself on when its list arrives). Gives up quietly after about 30 seconds. */
      var h0 = win.location && win.location.hash, tries = 0;
      if (h0 && parseHash(h0)) (function tryRoute() {
        var app = doc.getElementById("app"), ready = !app || (app.style && app.style.display === "block");
        if (ready && live.route(h0)) return;
        if (tries++ < 60) win.setTimeout(tryRoute, 500);
      })();
    }
    return live;
  }
  root.VPHQMenu = {
    GROUPS: GROUPS, groupsOf: groupsOf, parseHash: parseHash, create: create, start: start,
    sync: function (pane) { if (live) live.sync(pane); },
    hold: function (list) { if (live) live.hold(list); },
    known: function (pane) { if (live) live.known(pane); }
  };
  if (root.document && root.document.getElementById && root.document.getElementById("hqGroups")) start();
})(typeof window !== "undefined" ? window : this);
