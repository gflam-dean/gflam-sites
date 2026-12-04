/* ============================================================================
   HQ > ACCOUNT MANAGER (Dean, 2 Dec 2026; INBOX 1016-1019; migration 248). Loaded by app/hq.html with one line; started by
   VPAccountManager.init({ get, post, canSee, canTeam }) with hq.html's own workerGet / workerPost, so it has no login of its own.

   1. The 'Account manager' dropdown on every HQ > Prospects row (vp-prospects-hq.js puts VPAccountManager.slotHtml(p) in the
      row) and in every venue's Details in HQ > Venues (hq.html puts <div data-vpam="id"> there and calls venueBlock). One tap
      saves it (POST /admin/account-manager); under it: who set it and when. 'Not set' = the automatic messages sign with
      whoever has been emailing them.
   2. The list is the HQ TEAM (GET /admin/account-managers): every HQ login, read live, then the SENDING NAMES with no login.
   3. On the Team tab, under the staff logins: 'Sending names (no login)': add one (a name and the mailboxes it signs for) or
      switch one off. Owner only (the Worker says so too). A sending name can never sign in to anything.
   Owner and accounts only (the Worker answers nobody else). No em dashes.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  var H = { get: null, post: null, canSee: function () { return true; }, canTeam: function () { return false; } };
  var S = { team: null, venues: {}, ready: true, loading: null, err: "" };
  function amEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function when(t) { try { return new Date(t).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } }

  function load(force) {
    if (!H.get || !H.canSee()) return Promise.resolve(null);
    if (S.loading && !force) return S.loading;
    S.loading = H.get("/admin/account-managers").then(function (r) {
      if (!r || r.error) { S.err = (r && r.error) || "Could not load the team list."; S.team = S.team || null; }
      else { S.err = ""; S.team = r.team || []; S.venues = r.venues || {}; S.ready = r.senders_ready !== false; }
      fillAll();
      return r;
    }, function () { S.err = "Could not load the team list."; fillAll(); });
    return S.loading;
  }
  function optionsHtml(cur) {
    var admins = (S.team || []).filter(function (m) { return m.kind === "admin" && m.active; });
    var senders = (S.team || []).filter(function (m) { return m.kind === "sender" && m.active; });
    var opt = function (m) { return '<option value="' + amEsc(m.id) + '"' + (cur === m.id ? " selected" : "") + ">" + amEsc(m.display_name) + "</option>"; };
    return '<option value=""' + (cur ? "" : " selected") + ">Not set (whoever has been emailing them)</option>" +
      (admins.length ? '<optgroup label="HQ logins">' + admins.map(opt).join("") + "</optgroup>" : "") +
      (senders.length ? '<optgroup label="Sending names (no login)">' + senders.map(opt).join("") + "</optgroup>" : "");
  }
  function inner(venueId) {
    if (!S.team) return '<span class="note" style="margin:0">' + amEsc(S.err || "Loading the team list…") + "</span>";
    var c = S.venues[String(venueId).toLowerCase()] || null;
    var cur = c && c.team_id ? c.team_id : "";
    var by = c && c.changed_at ? "Set " + when(c.changed_at) + (c.changed_by ? " by " + c.changed_by : "") : "";
    var left = c && c.left_team ? "The person picked before is no longer on the team, so it is not set." : "";
    return '<select class="amsel" data-am-venue="' + amEsc(venueId) + '" aria-label="Account manager" style="width:auto;max-width:100%;display:inline-block;padding:5px 26px 5px 9px;font-size:12.5px">' +
      optionsHtml(cur) + "</select>" +
      '<span class="amby note" data-am-by="' + amEsc(venueId) + '" style="display:block;margin:4px 0 0">' + amEsc(left || by) + "</span>";
  }
  /* For a row that is drawn as a string (HQ > Prospects): the label and the dropdown, or a slot filled once the list arrives. */
  function slotHtml(p) {
    if (!p || !p.venue_id || !H.canSee()) return "";
    if (!S.team && !S.loading) load();
    if (p.account_manager !== undefined && S.venues[String(p.venue_id).toLowerCase()] === undefined && p.account_manager) S.venues[String(p.venue_id).toLowerCase()] = p.account_manager;
    return '<div><span class="k">Account manager</span><span data-am-slot="' + amEsc(p.venue_id) + '">' + inner(p.venue_id) + "</span></div>";
  }
  function fillAll() {
    if (!doc) return;
    var slots = doc.querySelectorAll("[data-am-slot]");
    for (var i = 0; i < slots.length; i++) slots[i].innerHTML = inner(slots[i].getAttribute("data-am-slot"));
    var boxes = doc.querySelectorAll("[data-vpam]");
    for (var j = 0; j < boxes.length; j++) if (boxes[j].getAttribute("data-loaded")) boxes[j].innerHTML = venueHtml(boxes[j].getAttribute("data-vpam"));
    teamBlock();
    setupSelect();
  }
  /* HQ > Set up a prospect: the 'Account manager' choice (INBOX 1113 (4)). The same team list; its pick goes as manager_id, the
     welcome is signed with that first name and it is saved as the new venue's account manager. Keeps what was picked. */
  function setupSelect() {
    var sel = doc && doc.getElementById("ppManager");
    if (!sel) return;
    var field = doc.getElementById("ppManagerField");
    if (field) field.style.display = H.canSee() ? "" : "none";
    if (!S.team) return;
    var cur = sel.value || "";
    sel.innerHTML = optionsHtml(cur).replace(">Not set (whoever has been emailing them)<", ">Not set (signed the venueplay team)<");
  }
  function venueHtml(venueId) {
    return '<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line-2)"><b>Account manager</b> ' +
      '<span data-am-slot="' + amEsc(venueId) + '">' + inner(venueId) + "</span>" +
      '<div class="note" style="margin:4px 0 0">The automatic emails and texts to this venue sign with this name. They still come from the mailbox that has been emailing them, so they land in the same conversation.</div></div>';
  }
  /* One venue's dropdown, inside its Details in HQ > Venues. */
  function venueBlock(venueId) {
    var box = doc && doc.querySelector('[data-vpam="' + venueId + '"]');
    if (!box || !H.canSee()) return;
    box.setAttribute("data-loaded", "1");
    box.innerHTML = venueHtml(venueId);
    if (!S.team) load();
  }
  function save(sel) {
    var vid = sel.getAttribute("data-am-venue"), to = sel.value || null;
    /* The status line of THIS dropdown: the same venue can be on the page twice (its Details in Venues and its Prospects row). */
    var slot = sel.closest ? sel.closest("[data-am-slot]") : null;
    var lineOf = function () { return (slot || doc).querySelector('[data-am-by="' + vid + '"]'); };
    var by = lineOf();
    sel.disabled = true;
    if (by) by.textContent = "Saving…";
    H.post("/admin/account-manager", { venue_id: vid, manager_id: to }).then(function (j) {
      sel.disabled = false;
      if (!j || j.error) {
        if (by) by.textContent = (j && j.error) || "Could not save. Nothing was changed.";
        var c0 = S.venues[String(vid).toLowerCase()];
        sel.value = c0 && c0.team_id ? c0.team_id : "";
        return;
      }
      if (j.account_manager) S.venues[String(vid).toLowerCase()] = j.account_manager; else delete S.venues[String(vid).toLowerCase()];
      fillAll();
      var b2 = lineOf();
      if (b2) b2.textContent = j.account_manager ? "Saved. " + b2.textContent : "Saved. Not set: they sign with whoever has been emailing them.";
    });
  }
  /* THE TEAM TAB: the sending names, under the staff logins. */
  function teamBlock() {
    var pane = doc && doc.getElementById("paneTeam");
    if (!pane || !H.canSee()) return;
    var box = doc.getElementById("amTeam");
    if (!box) { box = doc.createElement("div"); box.id = "amTeam"; pane.appendChild(box); }
    var senders = (S.team || []).filter(function (m) { return m.kind === "sender"; });
    var owner = H.canTeam();
    var rows = senders.length ? senders.map(function (m) {
      return '<tr' + (m.active ? "" : ' class="off"') + '><td class="vn">' + amEsc(m.display_name) + (m.active ? "" : ' <span class="vt">(off)</span>') + "</td>" +
        '<td style="white-space:normal">' + (m.mailboxes.length ? amEsc(m.mailboxes.join(", ")) : '<span style="color:var(--muted)">None yet</span>') + "</td>" +
        '<td style="text-align:right">' + (owner ? '<button class="mini" data-am-onoff="' + amEsc(m.id) + '" data-to="' + (m.active ? "0" : "1") + '">' + (m.active ? "Switch off" : "Switch on") + "</button>" : "") + "</td></tr>";
    }).join("") : '<tr><td colspan="3"><div class="empty" style="border:none;background:none">' + (S.team ? (S.ready ? "No sending names yet." : "Needs database change 248 before sending names can be added.") : amEsc(S.err || "Loading…")) + "</div></td></tr>";
    box.innerHTML = '<div class="lblk">Sending names (no login)</div>' +
      '<div class="note" style="margin:0 0 8px">Names our emails and texts are signed with that are not HQ logins, for example Harry Finch. They can be picked as a venue\'s Account manager. They cannot sign in to anything: no password, no access.</div>' +
      '<div class="panel"><div class="tscroll"><table><thead><tr><th>Name</th><th>Mailboxes it signs for</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div></div>" +
      (owner && S.ready ? '<div class="panel pad"><div class="addrow3">' +
        '<input type="text" id="amName" aria-label="Name it signs with" placeholder="Name it signs with, e.g. Harry Finch" maxlength="40">' +
        '<input type="text" id="amBoxes" aria-label="Mailboxes" placeholder="Mailboxes, e.g. harry@venueplayhq.com.au" class="mono">' +
        '<button class="btn pink" id="amAdd" type="button">Add</button></div>' +
        '<div class="errflash" id="amErr"></div></div>' : (owner ? "" : '<div class="restrict">Only an Owner can add or switch off sending names.</div>'));
  }
  function addName(btn) {
    var name = ((doc.getElementById("amName") || {}).value || "").trim(), boxes = ((doc.getElementById("amBoxes") || {}).value || "").trim();
    var err = doc.getElementById("amErr");
    var say = function (m) { if (err) { err.textContent = m; err.style.display = m ? "block" : "none"; } };
    if (!name) { say("Type the name it signs with."); return; }
    btn.disabled = true;
    H.post("/admin/team-name", { display_name: name, mailboxes: boxes }).then(function (j) {
      btn.disabled = false;
      if (!j || j.error) { say((j && j.error) || "Could not add. Nothing was added."); return; }
      load(true);
    });
  }
  function onOff(btn) {
    btn.disabled = true;
    H.post("/admin/team-name", { id: btn.getAttribute("data-am-onoff"), active: btn.getAttribute("data-to") === "1" }).then(function (j) {
      btn.disabled = false;
      if (!j || j.error) { if (root.vpTell) root.vpTell((j && j.error) || "Could not change it."); return; }
      load(true);
    });
  }
  if (doc) {
    doc.addEventListener("focusin", function (e) { var t = e.target; if (t && t.id === "ppManager" && !S.team) load(); });
    doc.addEventListener("change", function (e) { var t = e.target; if (t && t.matches && t.matches("select[data-am-venue]")) save(t); });
    doc.addEventListener("click", function (e) {
      var b = e.target && e.target.closest && e.target.closest("button"); if (!b) return;
      if (b.id === "amAdd") addName(b);
      else if (b.hasAttribute("data-am-onoff")) onOff(b);
    });
  }
  root.VPAccountManager = {
    init: function (h) { H.get = h.get; H.post = h.post; if (h.canSee) H.canSee = h.canSee; if (h.canTeam) H.canTeam = h.canTeam; return root.VPAccountManager; },
    load: load, slotHtml: slotHtml, venueBlock: venueBlock, teamBlock: teamBlock, setupSelect: setupSelect,
    _t: { S: S, inner: inner, optionsHtml: optionsHtml, venueHtml: venueHtml, save: save }
  };
})(typeof window !== "undefined" ? window : this);
