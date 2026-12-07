/* HQ > Players & privacy > DELETE A PLAYER (Jobs sheet row 624; Dean YES 27 Nov 2026, INBOX 923; migration 253).

   The screen for POST /admin/player-delete (HQ Owner only; the route re-checks). A mobile number and a reason, then
   "Look them up": a READ ONLY preview of what goes, per venue, and what is kept and why. Only then a "Delete" button,
   which arms; a second tap on "Yes, delete for good" (not before a second has passed, so a double click is never a
   delete) sends the preview's token. Changing the number or the reason, or Cancel, throws the preview away.

   THE NUMBER IS PERSONAL DATA. It is read from the box when a request is sent and nowhere else: never the console,
   the address, the browser's stores or a message this file writes; the box has autocomplete off and is cleared on
   Cancel, after a delete, and after an answer that did not come back. Anything the server sends is scrubbed of long
   digit runs before it is shown, belt and braces.

   AN ANSWER THAT DID NOT COME BACK IS NOT "NOTHING CHANGED". After the delete request has left the page, a dropped
   connection, an answer that does not read, or the route's unconfirmed reply says "We could not confirm".

   hq.html calls VPPlayerDelete.init() with its workerPost, the owner test and the card's holder, and refresh() once
   the sign-in is known. venueplay-backend/worker/player-delete.test.js runs this file with a fake page. */
(function (root) {
  "use strict";
  var H = { post: null, isOwner: function () { return false; }, mount: null };
  var REASONS = [
    ["player_request", "The player asked"],
    ["carer_request", "A parent or carer asked for them"],
    ["legal_request", "A legal request"],
    ["test", "A test number of ours"]
  ];
  var ARM_MS = 1000;
  var NOTE = "Deletes their venueplay profile and blanks their details on every venue's lists. Scores stay, shown as Player. Check the request came from their own mobile first.";
  var UNSURE = "We could not confirm the delete. It may already be done. Look them up again: whatever it still finds is what is left, and a second delete is safe.";
  var state = { busy: false, token: null, armedAt: 0, bound: null, now: function () { return Date.now(); } };

  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function scrub(s){ return String(s==null?"":s).replace(/\+?\d[\d\s().\-]{6,}\d/g, "[number hidden]"); }
  function whole(n){ n = Math.floor(Number(n) || 0); return n < 0 ? 0 : n; }
  function plural(n, one, many){ n = whole(n); return n + " " + (n === 1 ? one : many); }

  var TXT = "font-size:15px;line-height:1.5;color:var(--muted)";
  var BTN = "min-height:44px;font-size:15px";
  var STRONG = 'style="font-weight:700;color:var(--text)"';

  function formHtml() {
    var opts = REASONS.map(function (r) { return '<option value="' + r[0] + '">' + esc(r[1]) + '</option>'; }).join("");
    return '<div class="lblk" style="margin-top:26px">Delete a player</div>' +
      '<div class="panel pad" style="margin-bottom:14px">' +
      '<div class="note" data-pd="note" style="margin:0 0 10px">' + esc(NOTE) + '</div>' +
      '<label for="pdPhone" style="display:block;font-size:15px;font-weight:700;margin:0 0 6px">Their mobile number</label>' +
      '<input id="pdPhone" data-pd="phone" type="tel" inputmode="tel" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="0412 345 678" style="width:100%;max-width:340px;min-height:44px;font-size:16px;box-sizing:border-box">' +
      '<label for="pdReason" style="display:block;font-size:15px;font-weight:700;margin:14px 0 6px">Why</label>' +
      '<select id="pdReason" data-pd="reason" style="width:100%;max-width:340px;min-height:44px;font-size:16px;box-sizing:border-box">' + opts + '</select>' +
      '<div style="margin-top:14px"><button class="btn ghost" data-pd="look" style="' + BTN + '">Look them up</button> ' +
      '<button class="btn ghost" data-pd="del" style="' + BTN + ';display:none">Delete this player</button> ' +
      '<button class="btn ghost" data-pd="cancel" style="' + BTN + ';display:none">Cancel</button></div>' +
      '<div data-pd="out" role="status" aria-live="polite" style="' + TXT + ';margin-top:12px"></div></div>';
  }

  function el(k) { return H.mount && H.mount.querySelector ? H.mount.querySelector('[data-pd="' + k + '"]') : null; }
  function say(html) { var o = el("out"); if (o) o.innerHTML = html; }
  function show(k, on) { var b = el(k); if (b) b.style.display = on ? "inline-block" : "none"; }
  function label(k, t) { var b = el(k); if (b) b.textContent = t; }
  function busy(on) { state.busy = !!on; ["look", "del", "cancel"].forEach(function (k) { var b = el(k); if (b) b.disabled = !!on; }); }
  function clearNumber() { var p = el("phone"); if (p) p.value = ""; }
  function forget() { state.token = null; state.armedAt = 0; show("del", false); show("cancel", false); label("del", "Delete this player"); }

  function venueLine(v, done) {
    v = v || {};
    var bits = [];
    if (whole(v.players)) bits.push(plural(v.players, "player list entry", "player list entries") + (done ? " blanked" : " to blank"));
    if (whole(v.signups)) bits.push(plural(v.signups, "sign-up", "sign-ups") + (done ? " blanked" : " to blank"));
    if (whole(v.raffles)) bits.push(plural(v.raffles, "raffle entry", "raffle entries") + (done ? " deleted" : " to delete"));
    if (whole(v.raffles_open)) bits.push(plural(v.raffles_open, "entry", "entries") + " in an open raffle kept");
    if (whole(v.members)) bits.push(plural(v.members, "members list row", "members list rows") + " kept");
    var mail = "";
    if (done) { if (v.emailed === "sent") mail = ". Emailed: it downloaded its list"; else if (v.emailed) mail = ". NOT emailed (" + esc(scrub(v.emailed)) + "): email them by hand"; }
    else if (v.downloaded === true) mail = ". It downloaded its list, so it will be emailed";
    else if (v.downloaded === null) mail = ". Could not check its downloads";
    return '<li>' + esc(scrub(v.venue || "A venue")) + ': ' + esc(bits.join(", ")) + mail + '</li>';
  }
  function profileLines(r, done) {
    var verb = done ? "" : " to delete";
    return '<ul style="margin:6px 0 0;padding-left:20px">' +
      '<li>' + plural(r.profiles, "venueplay profile", "venueplay profiles") + verb + ', with ' + plural(r.consents, "consent record", "consent records") + ' and ' + plural(r.number_changes, "number change", "number changes") + '</li>' +
      '<li>' + plural(r.coaster_contacts, "Coaster Trivia contact", "Coaster Trivia contacts") + verb + ', ' + plural(r.coaster_plays, "Coaster Trivia score", "Coaster Trivia scores") + ' renamed Player</li>' +
      '<li>' + plural(r.players, "player list entry", "player list entries") + ' and ' + plural(r.signups, "sign-up", "sign-ups") + ' blanked (scores kept as Player), ' + plural(r.raffle_entrants, "raffle entry", "raffle entries") + ' in drawn raffles deleted</li>' +
      '<li>' + plural(r.old_optins, "row", "rows") + ' on the old opt-in list (name, email, mobile)' + (done ? ' deleted' : ' to delete') + '</li></ul>';
  }
  function keptHtml(r) {
    var k = Array.isArray(r.kept) ? r.kept : [];
    if (!k.length) return "";
    return '<div style="margin-top:10px" ' + STRONG + '>Kept:</div><ul style="margin:6px 0 0;padding-left:20px">' +
      k.map(function (s) { return '<li>' + esc(scrub(s)) + '</li>'; }).join("") + '</ul>';
  }
  function venuesHtml(r, done) {
    var vs = Array.isArray(r.venues) ? r.venues : [];
    if (!vs.length) return '<div style="margin-top:10px">No venue list holds this number.</div>';
    return '<div style="margin-top:10px" ' + STRONG + '>Venues:</div><ul style="margin:6px 0 0;padding-left:20px">' +
      vs.map(function (v) { return venueLine(v, done); }).join("") + '</ul>';
  }
  function previewHtml(r) {
    if (!r.found) {
      return '<div ' + STRONG + '>We hold nothing for that number, so there is nothing to delete.</div>' +
        '<div>If it was deleted before, that is why. If they play again and give their mobile, they start as a new player.</div>' + keptHtml(r);
    }
    var h = '<div ' + STRONG + '>This is what goes:</div>' + profileLines(r, false) + venuesHtml(r, false) + keptHtml(r);
    if (r.can_delete === false || whole(r.in_play)) h += '<div style="margin-top:10px" ' + STRONG + '>They are in a game that is on now. Try again after it ends.</div>';
    else h += '<div style="margin-top:10px">This cannot be undone.</div>';
    return h;
  }
  function doneHtml(r) {
    if (!r.found) return '<div ' + STRONG + '>Nothing was left to delete for that number.</div>' + keptHtml(r);
    var h = '<div ' + STRONG + '>Deleted.</div>' + profileLines(r, true) + venuesHtml(r, true) + keptHtml(r);
    if (r.warning) h += '<div style="margin-top:10px" ' + STRONG + '>' + esc(scrub(r.warning)) + '</div>';
    return h + '<div style="margin-top:10px">If they play again and give their mobile, they start as a new player. Tell them so.</div>';
  }
  function errHtml(e) {
    e = String(e || "That did not work. Nothing was changed.");
    return '<div ' + STRONG + '>' + esc(scrub(e)) + '</div>' + (/Nothing (was )?changed/.test(e) ? "" : '<div>Nothing was changed.</div>');
  }
  /* After the delete request left the page: an unknown outcome is said as unknown. A 404 "not deployed" is a sure
     nothing-changed (workerPost answers it before anything ran). */
  function unsure(r) {
    var e = String(r.error || "");
    if (r.unconfirmed === true) return true;
    if (r.degraded && !/not deployed yet/i.test(e)) return true;
    if (/^Unexpected response/i.test(e)) return true;
    return !r.error && r.ok !== true;
  }
  function send(body) {
    var p;
    try { p = H.post("/admin/player-delete", body); } catch (e) { p = null; }
    return p && typeof p.then === "function" ? p : null;
  }

  function onLook() {
    if (!H.isOwner() || state.busy) return;
    var phone = el("phone"), reason = el("reason"); if (!phone || !reason) return;
    forget();
    if (String(phone.value || "").replace(/\D/g, "").length < 9) { say(errHtml("Type their whole mobile number first. Nothing was changed.")); return; }
    busy(true); say("Looking…");
    var p = send({ step: "preview", phone: String(phone.value || ""), reason: String(reason.value || "") });
    var done = function (r) {
      busy(false); r = r || {};
      if (r.error || r.ok !== true || r.step !== "preview") { say(errHtml(r.error)); return; }
      say(previewHtml(r));
      if (r.found && r.can_delete !== false && /^[0-9a-f]{32}$/.test(String(r.token || ""))) { state.token = String(r.token); show("del", true); show("cancel", true); }
    };
    if (!p) { done({ error: "That did not work. Nothing was changed." }); return; }
    p.then(done, function () { done({ error: "Could not look just now. Nothing was changed." }); });
  }
  function onDelete() {
    if (!H.isOwner() || state.busy || !state.token) return;
    if (!state.armedAt) { state.armedAt = state.now(); label("del", "Yes, delete for good"); return; }
    if (state.now() - state.armedAt < ARM_MS) return;      // a double click is never a delete
    var phone = el("phone"), reason = el("reason"); if (!phone || !reason) return;
    var body = { step: "confirm", phone: String(phone.value || ""), reason: String(reason.value || ""), token: state.token };
    busy(true); say("Deleting…");
    var p = send(body); body = null;
    var done = function (r) {
      busy(false); r = r || {};
      if (unsure(r)) { clearNumber(); forget(); say('<div ' + STRONG + '>' + esc(UNSURE) + '</div>'); return; }
      if (r.error || r.ok !== true || r.step !== "done") { forget(); say(errHtml(r.error)); return; }
      clearNumber(); forget(); say(doneHtml(r));
    };
    if (!p) { forget(); say(errHtml("That did not work. Nothing was changed.")); busy(false); return; }
    p.then(done, function () { done({ unconfirmed: true }); });
  }
  function onCancel() { forget(); clearNumber(); say(""); }
  /* A new number or reason throws the preview away: the token was for the old one. */
  function onChange(e) {
    var k = e && e.target && e.target.getAttribute ? e.target.getAttribute("data-pd") : null;
    if ((k === "phone" || k === "reason") && (state.token || state.armedAt)) { forget(); say(""); }
  }

  function refresh() {
    var m = H.mount; if (!m) return;
    if (!H.isOwner()) { m.innerHTML = ""; if (m.style) m.style.display = "none"; state.token = null; state.armedAt = 0; return; }
    m.innerHTML = formHtml(); if (m.style) m.style.display = "";
    state.token = null; state.armedAt = 0; state.busy = false;
    if (state.bound !== m) {
      state.bound = m;
      m.addEventListener("click", function (e) {
        var t = e && e.target && e.target.closest ? e.target.closest("[data-pd]") : null; if (!t) return;
        var k = t.getAttribute("data-pd");
        if (k === "look") onLook(); else if (k === "del") onDelete(); else if (k === "cancel") onCancel();
      });
      m.addEventListener("input", onChange);
      m.addEventListener("change", onChange);
    }
  }
  function init(h) { H.post = h.post; H.isOwner = h.isOwner || H.isOwner; H.mount = h.mount; if (h.now) state.now = h.now; return api; }
  var api = { init: init, refresh: refresh, formHtml: formHtml, previewHtml: previewHtml, doneHtml: doneHtml, REASONS: REASONS, NOTE: NOTE, ARM_MS: ARM_MS };
  root.VPPlayerDelete = api;
})(typeof window !== "undefined" ? window : this);
