/* vp-venue-find.js: "FIND YOUR VENUE" ON EVERY FORM THAT ASKS FOR A VENUE (Jobs 534, Dean 22 Nov 2026).

   The same search as Coaster Trivia and the offer sign-up (the game Worker's GET /coaster/venues?q=, pubs first, by name or suburb,
   three letters at least). A search box is put just above a form's venue name box; picking a result fills that box (it stays
   shown and editable: a licence name can be old) and the postcode box when the result has one, and pub or club where the form
   asks it. "Can't find it" is just typing the boxes, as before. NO form's fields, names, ids or submit change: the search box has no
   name, and nothing here sends anything but the search itself.

   It adds the box with script, so a form needs no markup change. Forms wired here: the Talk to us form (#ct-venue), every
   subscribe form (form[data-vps], vp-subscribe.js), and the card form's venue rows (VPVenueFind.attach from addVenueRow).
   The offer sign-up (#st-form) has its own markup and code in vp-start.js, which keeps its own copy of the pub/club words.

   VPVenueFind.attach(nameInput, { postcode: input|null, kind: function(kind)|null, before: element })
   No em dashes, lowercase venueplay. ES5. */
(function (root) {
  "use strict";
  var doc = root.document;
  var GAME = root.VP_GAME_API || "https://game.venueplay.com.au";
  /* The Worker's own word lists (venueplay-game.js COASTER_KIND_PUB / COASTER_KIND_CLUB): a pub word wins ("Club Hotel" is a pub). */
  var KIND_PUB = /(?:^|[^a-z])(hotels?|pubs?|taverns?|inns?|arms)(?![a-z])/i;
  var KIND_CLUB = /(?:^|[^a-z])(rsl|clubs?|bowls|leagues)(?![a-z])/i;
  function guessKind(name) { var n = String(name || ""); return KIND_PUB.test(n) ? "pub" : KIND_CLUB.test(n) ? "club" : ""; }
  function fromMatch(m) {
    m = m || {};
    var pc = String(m.postcode || "").trim();
    return { venue: String(m.name || "").trim(), postcode: /^\d{4}$/.test(pc) ? pc : "", kind: guessKind(m.name), on: !!m.on };
  }
  function where(m) { var a = []; if (m.suburb) a.push(m.suburb); if (m.state) a.push(m.state); return a.join(", "); }
  var n = 0, styled = false;
  function css() {
    if (styled || !doc.head) return; styled = true;
    var s = doc.createElement("style");
    s.textContent = ".vf{flex:1 1 100%;grid-column:1/-1;width:100%;min-width:0;display:flex;flex-direction:column;gap:8px}" +
      ".vf input{width:100%;box-sizing:border-box}.vf-hint{margin:0;font-size:14px;line-height:1.4;color:#B9B2C7}.vf-hint:empty{display:none}" +
      ".vf-picks{display:flex;flex-direction:column;gap:8px}.vf-picks[hidden]{display:none}" +
      ".vf-pick{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;min-height:52px;padding:10px 14px;text-align:left;cursor:pointer;" +
      "border:1px solid rgba(255,255,255,.18);border-radius:11px;background:#0b0b0d;color:#fff;font:700 16px/1.3 Manrope,system-ui,sans-serif}" +
      ".vf-pick:hover{border-color:#FF1F8E}.vf-pick:focus-visible{outline:2px solid #FF1F8E;outline-offset:2px}" +
      ".vf-pick small{font-size:14px;font-weight:500;color:#B9B2C7}";
    doc.head.appendChild(s);
  }
  function fire(el) { try { el.dispatchEvent(new root.Event("input", { bubbles: true })); el.dispatchEvent(new root.Event("change", { bubbles: true })); } catch (e) {} }

  function attach(name, o) {
    o = o || {};
    if (!name || name.getAttribute("data-vf") || !doc) return null;
    name.setAttribute("data-vf", "1");
    css();
    var id = "vf-" + (++n), before = o.before || (name.closest && name.closest(".field, label")) || name;
    if (/pair/.test((before.parentNode && before.parentNode.className) || "")) before = before.parentNode;   // the venue and postcode sit as a pair: the search goes above the pair
    var field = /(^|\s)field(\s|$)/.test(before.className || "") || before !== (o.before || null) && /pair/.test(before.className || "");
    var wrap = doc.createElement("div"); wrap.className = "vf" + (field ? " field full" : "");
    var input = doc.createElement("input");
    input.type = "search"; input.id = id; input.autocomplete = "off"; input.spellcheck = false; input.maxLength = 80;
    input.placeholder = "Find your venue: type the name or suburb";
    input.setAttribute("autocapitalize", "words"); input.setAttribute("enterkeyhint", "search");
    input.setAttribute("aria-describedby", id + "-h"); input.setAttribute("aria-controls", id + "-p");
    if (field) { var lb = doc.createElement("label"); lb.htmlFor = id; lb.textContent = "Find your venue"; wrap.appendChild(lb); }
    else input.setAttribute("aria-label", "Find your venue");
    /* the page's own box styling, when the venue box carries a class (the card form's rows) */
    if (name.className) input.className = String(name.className).replace(/\bv-name\b/, "").trim();
    var hint = doc.createElement("p"); hint.className = "vf-hint"; hint.id = id + "-h"; hint.setAttribute("role", "status"); hint.setAttribute("aria-live", "polite");
    var picks = doc.createElement("div"); picks.className = "vf-picks"; picks.id = id + "-p"; picks.setAttribute("role", "group"); picks.setAttribute("aria-label", "Venues that match"); picks.hidden = true;
    wrap.appendChild(input); wrap.appendChild(hint); wrap.appendChild(picks);
    before.parentNode.insertBefore(wrap, before);

    var seq = 0, timer = null;
    function render(list) {
      picks.textContent = "";
      list.forEach(function (m) {
        var b = doc.createElement("button"), t = doc.createElement("span"), w = where(m);
        b.type = "button"; b.className = "vf-pick"; t.textContent = m.name; b.appendChild(t);
        var sub = [w, m.on ? "already on venueplay" : ""].filter(Boolean).join(" · ");
        if (sub) { var sm = doc.createElement("small"); sm.textContent = sub; b.appendChild(doc.createTextNode(" ")); b.appendChild(sm); }
        b.addEventListener("click", function () { pick(m); });
        picks.appendChild(b);
      });
      picks.hidden = !list.length;
    }
    function pick(m) {
      var f = fromMatch(m);
      name.value = f.venue; fire(name);
      if (o.postcode && f.postcode) { o.postcode.value = f.postcode; fire(o.postcode); }
      if (o.kind && f.kind) o.kind(f.kind);
      render([]); hint.textContent = ""; input.value = f.venue;
      var next = (o.postcode && !String(o.postcode.value || "").trim()) ? o.postcode : name;
      if (next && next.focus) next.focus();
    }
    function search(typed) {
      var mine = ++seq; hint.textContent = "Looking...";
      root.fetch(GAME + "/coaster/venues?q=" + encodeURIComponent(typed)).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { j = j || {}; j._status = r.status; return j; });
      }).then(function (j) {
        if (mine !== seq) return;
        if (j._status === 429) { render([]); hint.textContent = "Lots of searches on this wifi. Wait a minute, or type your venue below."; return; }
        if (j._status !== 200) { render([]); hint.textContent = "Search isn’t working right now. Type your venue name and postcode instead."; return; }
        var m = j.matches || []; render(m);
        hint.textContent = m.length ? (j.more ? "More match. Keep typing to narrow it." : "") : "Not on our list? Type your venue below.";
      }, function () { if (mine !== seq) return; render([]); hint.textContent = "Search isn’t working right now. Type your venue name and postcode instead."; });
    }
    input.addEventListener("input", function () {
      root.clearTimeout(timer);
      var typed = String(input.value || ""), flat = typed.replace(/[^A-Za-z0-9]/g, "");
      if (flat.length < 3) { seq++; render([]); hint.textContent = typed.trim() ? "Keep typing: three letters finds it." : ""; return; }
      timer = root.setTimeout(function () { search(typed); }, 250);
    });
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") e.preventDefault(); });   // Go here is not the form's submit
    return wrap;
  }

  function auto() {
    var ct = doc.getElementById("ct-venue");
    if (ct) attach(ct, { postcode: doc.getElementById("ct-postcode") });
    var forms = doc.querySelectorAll("form[data-vps]");
    for (var i = 0; i < forms.length; i++) {
      var v = forms[i].querySelector('input[name="venue"]'), p = forms[i].querySelector('input[name="postcode"]');
      if (v) attach(v, { postcode: p });
    }
  }
  root.VPVenueFind = { attach: attach, guessKind: guessKind, fromMatch: fromMatch };
  if (doc) { if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", auto); else auto(); }
})(this);
