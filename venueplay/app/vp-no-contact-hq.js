/* ============================================================================
   HQ > VENUES > DETAILS: "DON'T CONTACT" (Jobs row 248, Tue 15 Dec 2026; migration 254).

   One switch per venue. ON stops every AUTOMATIC email and text to the venue: the reminders, the monthly report, receipts
   and card emails, the queued sign-in texts and everything the Mac sends by itself. Their account keeps working (sign-in,
   games, billing), and anything a person sends from HQ still goes. Who turned it on, when and why shows under it, and
   every change is written to the audit (venue_no_contact_on / venue_no_contact_off).

   NEVER AUTOMATIC: only a tap here turns it on. A failed card is "paused, bill owing", never this (Dean, 2 Dec 2026).
   The venue never sees it anywhere: it is kept in an HQ-only table (vp_venue_no_contact, migration 254).

   hq.html puts <div data-vpnc="VENUE ID"> in a venue's Details and calls VPNoContact.venueBlock(id) after every draw;
   it starts this with VPNoContact.init({ post, ask, askText, tell, canSee }) using its own workerPost and dialogs, so this
   file has no login of its own. Owner and accounts only (the Worker says so too). No em dashes.
   tools/test-no-contact-248.js runs it with a fake page and Worker.
   ========================================================================== */
(function (root) {
  "use strict";
  var H = { post: null, ask: null, askText: null, tell: null, canSee: function () { return false; } };
  var CACHE = {};   // venue id -> { at, r }
  var LABEL = "Don't contact";
  /* Until the Mac's half of row 248 is installed (option B, after the guard; main, INBOX 1213, 7 Dec 2026), the prospect
     autopilot on the Mac does not read this switch yet. Say so plainly, under the switch and in the confirm. Take this
     out when the Mac part is in. */
  var MAC_NOTE = "Automatic prospect emails from the Mac stop from 15 Dec; until then also add the venue to the leave-alone list.";
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function when(t) { try { return new Date(t).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } }

  function init(h) {
    H.post = h.post; H.ask = h.ask; H.askText = h.askText; H.tell = h.tell;
    if (h.canSee) H.canSee = h.canSee;
    return api;
  }

  /* The words under the switch, from the Worker's answer. */
  function blockHtml(id, r) {
    if (!r) return '<div class="vpnc" style="margin-top:8px"><b>' + LABEL + '</b> <span style="color:var(--ink-3,#6b6b78)">checking&hellip;</span></div>';
    if (r.error) return '<div class="vpnc" style="margin-top:8px"><b>' + LABEL + '</b> <span style="color:var(--ink-3,#6b6b78)">' + esc(r.error) + '</span></div>';
    var on = r.on === true;
    var line = on
      ? 'On' + (r.at ? ' since ' + esc(when(r.at)) : '') + (r.by ? ', set by ' + esc(r.by) : '') + '.' + (r.reason ? ' Why: ' + esc(r.reason) : '') +
        ' No automatic emails or texts go to this venue (receipts and card emails stop only when every venue on the account is on). Their account keeps working, and anything you send from HQ still goes.'
      : 'Off. Automatic emails and texts go as normal.';
    var btn = r.ready === false
      ? '<span style="color:var(--ink-3,#6b6b78)"> (needs migration 254 before it can be turned on)</span>'
      : ' <button class="mini" data-vpnc-set="' + esc(id) + '" data-on="' + (on ? "0" : "1") + '">' + (on ? "Turn off" : "Turn on") + "</button>";
    return '<div class="vpnc" style="margin-top:8px"><b>' + LABEL + '</b> ' + line + btn +
      '<div class="vpnc-mac" style="margin-top:4px;color:var(--ink-3,#6b6b78)">' + esc(MAC_NOTE) + "</div></div>";
  }
  function draw(id) {
    var doc = root.document;
    if (!doc) return;
    var el = doc.querySelector('[data-vpnc="' + String(id).replace(/"/g, "") + '"]');
    if (!el) return;
    var c = CACHE[id];
    el.innerHTML = blockHtml(id, c ? c.r : null);
  }
  /* Fill the block in a venue's Details (owner and accounts only; everyone else sees nothing). Kept 20 seconds. */
  function venueBlock(id) {
    if (!id || !H.post || !H.canSee()) return Promise.resolve(null);
    var c = CACHE[id];
    if (c && Date.now() - c.at < 20000) { draw(id); return Promise.resolve(c.r); }
    draw(id);
    return H.post("/admin/venue/no-contact", { venue_id: id, preview: true }).then(function (r) {
      r = r || {};
      CACHE[id] = { at: Date.now(), r: (r.ok ? r : { error: r.error || "Could not read it." }) };
      draw(id);
      return r;
    }, function () { CACHE[id] = { at: Date.now(), r: { error: "Could not read it." } }; draw(id); return null; });
  }

  function onText(name) {
    return "Turn on " + LABEL + " for " + (name || "this venue") + "?\n\n" +
      "No automatic emails or texts will go to them: reminders, the monthly report, queued texts and everything the Mac sends by itself. " +
      "Receipts and card emails stop too once every venue on their account is on Don't contact, so they will NOT hear about a card that fails. " +
      "Their account keeps working, and anything you send from HQ still goes.\n\n" + MAC_NOTE;
  }
  function offText(name) {
    return "Turn off " + LABEL + " for " + (name || "this venue") + "?\n\nAutomatic emails and texts will go to them again, as for any venue.";
  }
  /* The switch. Resolves to the Worker's answer when it changed, else null. Cancel at any step sends nothing. */
  function set(id, on, name) {
    if (!id || !H.post) return Promise.resolve(null);
    if (!H.canSee()) { H.tell("Only an HQ owner or accounts login can change " + LABEL + "."); return Promise.resolve(null); }
    var go = function (reason) {
      return H.post("/admin/venue/no-contact", on ? { venue_id: id, on: true, reason: reason || "" } : { venue_id: id, on: false }).then(function (r) {
        r = r || {};
        if (r.error || !r.ok) { H.tell("That did not save: " + (r.error || "no answer from the server.") + " Nothing changed."); return null; }
        CACHE[id] = { at: Date.now(), r: { ok: true, ready: true, on: r.on, at: r.at, by: r.by, reason: r.reason } };
        draw(id);
        if (r.note) H.tell(r.note);
        return r;
      });
    };
    if (!on) return H.ask(offText(name)).then(function (ok) { return ok ? go("") : null; });
    return H.askText("Why? (optional, kept with who and when)", "").then(function (why) {
      if (why === null || why === undefined) return null;
      var reason = String(why).replace(/\s+/g, " ").trim();
      if (reason.length > 500) { H.tell("Keep the reason under 500 characters."); return null; }
      return H.ask(onText(name)).then(function (ok) { return ok ? go(reason) : null; });
    });
  }

  var api = { init: init, venueBlock: venueBlock, set: set, blockHtml: blockHtml, onText: onText, offText: offText, LABEL: LABEL };
  root.VPNoContact = api;
})(typeof window !== "undefined" ? window : this);
