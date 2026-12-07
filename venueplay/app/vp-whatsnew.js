/* vp-whatsnew.js: WHAT'S NEW, BY GAME (Jobs rows 286 + 343; Dean, INBOX 137, 177, 180).

   New game features ship switched off and say nothing. Dean edits each item's words in HQ (Support > What's new,
   vp-whatsnew-hq.js) and taps Approve. An approved item:
     - shows in the account's What's new list (Your account, Game settings) straight away
     - pops up ONCE on the host console's games menu, at each login's next sign-in after it was approved:
         console only: the TV and the player phones never load this file (a suite checks)
         never mid-game: not while a game is open here or a night is live on this device (asked twice: before the
           list is read and again just before it paints)
         never to a venue already using it: each item's used_if in /app/whats-new.json. If we cannot tell (a read
           failed), the item is left out rather than tell a venue about a thing it already runs
         at most one pop-up a week per login: anything approved since waits and shows in the next one
         only items approved after the login was made: a new venue is not handed the whole history
         not to HQ View as (role "admin"): that is not the venue's login
       What was shown is kept on the login itself (Auth user_metadata.vp_whats_new = { ids, last }, set with updateUser,
       which needs no migration) and on this device (localStorage), so a second device does not show it again.
   OFF BY DEFAULT: the items come from the billing Worker's POST /account/whats-new, which answers { on: false } until
   its WHATS_NEW variable is 'on'. Off, nothing is shown anywhere and the account's card stays hidden.

   VPWhatsNew.maybeShow(opts) is the one entry point for the console and VPWhatsNew.paintAccount(opts) for the account
   page; the rest is exported so tools/test-whats-new.js can run it. */
(function (root) {
  "use strict";
  var DATA_URL = "/app/whats-new.json";
  var API = "https://api.venueplay.com.au";
  var GAMES = [["trivia", "Trivia"], ["musical", "Musical bingo"], ["bingo", "Bingo"], ["raffle", "Raffles"], ["members", "Members draws"]];
  var META_KEY = "vp_whats_new";
  var WEEK_MS = 7 * 24 * 3600 * 1000;
  var MAX_IDS = 200;
  var ROLES = { owner: 1, manager: 1, host: 1 };

  function gameName(g) { for (var i = 0; i < GAMES.length; i++) if (GAMES[i][0] === g) return GAMES[i][1]; return ""; }
  function seenKey(userId) { return "vpWhatsNew:" + String(userId || ""); }
  function ms(iso) { var t = Date.parse(String(iso || "")); return isFinite(t) ? t : NaN; }

  /* The approved items (from the Worker) with the builders' list's used_if and shipped date added by id. An approved
     item the list no longer has still shows (Dean approved it); it simply has nothing to say "already used". */
  function merge(catalogue, approved) {
    var byId = {};
    ((catalogue && Array.isArray(catalogue.items)) ? catalogue.items : []).forEach(function (c) { if (c && c.id) byId[c.id] = c; });
    return (Array.isArray(approved) ? approved : []).filter(function (a) {
      return a && a.id && a.approved_at && gameName(a.game) && String(a.title || "").trim();
    }).map(function (a) {
      var c = byId[a.id] || {};
      return { id: a.id, game: a.game, title: String(a.title), body: String(a.body || ""), approved_at: a.approved_at,
               shipped: a.shipped || c.shipped || "", used_if: c.used_if || null };
    });
  }

  /* Does this venue already use it? true, false, or null when a fact we need was not read. */
  function oneTest(t, facts) {
    if (!t || !t.kind) return null;
    if (t.kind === "device") {
      var v = null;
      try { v = facts.device ? facts.device(String(t.key || "").replace("{venue}", facts.venueId || "")) : null; } catch (e) { return null; }
      return v === t.equals;
    }
    if (t.kind === "pref" || t.kind === "column") {
      var s = facts.settings;
      if (!s || typeof s !== "object") return null;
      if (t.kind === "column") return s[t.column] === t.equals;
      var gp = s.game_prefs && s.game_prefs[t.game];
      return !!(gp && gp[t.key] === t.equals);
    }
    if (t.kind === "list") {
      var sc = facts.screen;
      if (!sc || typeof sc !== "object") return null;
      var l = sc[t.column];
      return Array.isArray(l) && l.length >= (t.min || 1);
    }
    return null;
  }
  function isUsed(item, facts) {
    var tests = Array.isArray(item.used_if) ? item.used_if : (item.used_if ? [item.used_if] : []);
    if (!tests.length) return false;   // nothing to switch on: never "already used"
    var unknown = false;
    for (var i = 0; i < tests.length; i++) {
      var r = oneTest(tests[i], facts || {});
      if (r === true) return true;
      if (r === null) unknown = true;
    }
    return unknown ? null : false;
  }
  function needsScreen(list) {
    return list.some(function (it) { var t = Array.isArray(it.used_if) ? it.used_if : (it.used_if ? [it.used_if] : []); return t.some(function (x) { return x && x.kind === "list"; }); });
  }

  /* What this login has been shown: the login's own record and this device's, put together. */
  function seenOf(userId, meta, store) {
    var ids = {}, last = 0;
    function take(o) {
      if (!o || typeof o !== "object") return;
      (Array.isArray(o.ids) ? o.ids : []).forEach(function (x) { ids[String(x)] = 1; });
      var t = ms(o.last); if (isFinite(t) && t > last) last = t;
    }
    take(meta && meta[META_KEY]);
    try { if (store) { var raw = store.getItem(seenKey(userId)); if (raw) take(JSON.parse(raw)); } } catch (e) {}
    return { ids: ids, last: last };
  }

  /* The pop-up's list: not shown before, approved after the login was made, and not already used here. */
  function unseen(list, seen, userCreated) {
    var born = ms(userCreated);
    return list.filter(function (it) {
      if (seen && seen.ids && seen.ids[it.id]) return false;
      var at = ms(it.approved_at);
      if (!isFinite(at)) return false;
      return !(isFinite(born) && at < born);
    });
  }
  function popupItems(list, seen, facts, userCreated) {
    return unseen(list, seen, userCreated).filter(function (it) { return isUsed(it, facts) === false; });
  }
  /* Grouped in the house game order: [{game, name, items}], empty games left out, newest approval first. */
  function byGame(list) {
    var out = [];
    GAMES.forEach(function (g) {
      var mine = list.filter(function (it) { return it.game === g[0]; });
      mine.sort(function (a, b) { return String(b.approved_at || "").localeCompare(String(a.approved_at || "")); });
      if (mine.length) out.push({ game: g[0], name: g[1], items: mine });
    });
    return out;
  }

  /* The whole rule in one place. */
  function shouldShow(o) {
    o = o || {};
    if (o.surface !== "console") return false;
    if (!ROLES[o.role]) return false;                 // HQ View as ("admin") is not the venue's login
    if (!o.userId) return false;
    if (o.midGame) return false;
    if (o.lastShown && isFinite(o.now) && o.now - o.lastShown < WEEK_MS) return false;   // one pop-up a week per login
    return !!(o.items && o.items.length);
  }
  function markSeen(userId, ids, now, meta, client, store) {
    var cur = seenOf(userId, meta, store), all = Object.keys(cur.ids);
    ids.forEach(function (x) { if (all.indexOf(x) === -1) all.push(x); });
    if (all.length > MAX_IDS) all = all.slice(all.length - MAX_IDS);
    var rec = { ids: all, last: new Date(now).toISOString() };
    try { if (store) store.setItem(seenKey(userId), JSON.stringify(rec)); } catch (e) {}
    var d = {}; d[META_KEY] = rec;
    try { if (client && client.auth && client.auth.updateUser) return Promise.resolve(client.auth.updateUser({ data: d })).catch(function () {}); } catch (e) {}
    return Promise.resolve();
  }

  /* ---------- painting ---------- */
  function el(d, tag, css, text) { var e = d.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  function fmtDate(iso) {
    var t = /T/.test(String(iso || "")) ? ms(iso) : NaN;   // a moment is dated in Brisbane (UTC+10 all year), a plain date as it is
    if (isFinite(t)) iso = new Date(t + 10 * 3600 * 1000).toISOString();
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!m) return "";
    var mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m[2] - 1];
    return (+m[3]) + " " + mon + " " + m[1];
  }
  function groupsInto(d, box, groups, dark, withDates) {
    var ink = dark ? "#fff" : "inherit", dim = dark ? "rgba(255,255,255,.78)" : "inherit", faint = dark ? "rgba(255,255,255,.55)" : "inherit";
    var line = dark ? "rgba(255,255,255,.1)" : "rgba(127,127,127,.25)";
    groups.forEach(function (g) {
      var sec = el(d, "div", "margin:16px 0 0"); sec.setAttribute("data-game", g.game);
      sec.appendChild(el(d, "div", "font-size:16px;font-weight:800;color:" + ink + ";margin:0 0 6px", g.name));
      g.items.forEach(function (it) {
        var row = el(d, "div", "padding:10px 0;border-top:1px solid " + line); row.setAttribute("data-item", it.id);
        row.appendChild(el(d, "div", "font-size:15px;font-weight:700;color:" + ink, it.title || ""));
        if (it.body) row.appendChild(el(d, "div", "font-size:14px;line-height:1.5;white-space:pre-line;color:" + dim + ";margin-top:2px;opacity:" + (dark ? "1" : ".85"), it.body));
        if (withDates && fmtDate(it.approved_at)) row.appendChild(el(d, "div", "font-size:12.5px;color:" + faint + ";margin-top:4px;opacity:" + (dark ? "1" : ".7"), "Added " + fmtDate(it.approved_at)));
        sec.appendChild(row);
      });
      box.appendChild(sec);
    });
  }
  /* The pop-up. Resolves when Got it is tapped (or Escape). */
  function showPopup(d, list, o) {
    o = o || {};
    return new Promise(function (resolve) {
      var old = d.getElementById("vpWhatsNew"); if (old && old.parentNode) old.parentNode.removeChild(old);
      var box = el(d, "div", "position:fixed;inset:0;z-index:2147483640;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;background:rgba(10,6,20,.9);font-family:Manrope,system-ui,-apple-system,sans-serif;color:#fff;text-align:left");
      box.id = "vpWhatsNew"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "vpWhatsNewT");
      var card = el(d, "div", "max-width:480px;width:100%;max-height:100%;overflow:auto;box-sizing:border-box;background:#1b1230;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:24px;line-height:1.5");
      var h = el(d, "div", "font-size:21px;font-weight:800;margin-bottom:4px", "What's new in venueplay"); h.id = "vpWhatsNewT";
      card.appendChild(h);
      card.appendChild(el(d, "div", "font-size:14px;color:rgba(255,255,255,.78)", "New things start switched off, so nothing has changed at your venue until you turn one on."));
      groupsInto(d, card, byGame(list), true, false);
      var row = el(d, "div", "display:flex;gap:10px;flex-wrap:wrap;margin-top:20px;align-items:center");
      if (o.allHref) {
        var a = el(d, "a", "flex:1;min-width:140px;min-height:48px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:800;padding:12px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.3);color:#fff;text-decoration:none", "See everything new");
        a.id = "vpWhatsNewAll"; a.href = o.allHref; row.appendChild(a);
      }
      var ok = el(d, "button", "flex:1;min-width:140px;min-height:48px;font:inherit;font-size:16px;font-weight:800;padding:12px 16px;border-radius:999px;cursor:pointer;border:0;background:#ff1f8e;color:#fff", "Got it");
      ok.type = "button"; ok.id = "vpWhatsNewOk"; row.appendChild(ok);
      card.appendChild(row); box.appendChild(card);
      var done = false;
      function close() { if (done) return; done = true; if (box.parentNode) box.parentNode.removeChild(box); try { d.removeEventListener("keydown", onKey, true); } catch (e) {} resolve(true); }
      function onKey(e) { if (e && (e.key === "Escape" || e.key === "Esc")) close(); }
      ok.addEventListener("click", function (e) { if (e && e.preventDefault) e.preventDefault(); close(); });
      try { d.addEventListener("keydown", onKey, true); } catch (e) {}
      d.body.appendChild(box);
      try { ok.focus(); } catch (e) {}
    });
  }
  /* The account's list: every approved item, grouped by game. Returns how many games it painted. */
  function renderPage(d, box, list) {
    if (!box) return 0;
    while (box.firstChild) box.removeChild(box.firstChild);
    var groups = byGame(list || []);
    groupsInto(d, box, groups, false, true);
    return groups.length;
  }

  /* ---------- reading ---------- */
  function fetchCatalogue(f) {
    f = f || root.fetch;
    if (!f) return Promise.resolve(null);
    return Promise.resolve(f(DATA_URL, { cache: "no-store" })).then(function (r) { return (r && r.ok) ? r.json() : null; }).catch(function () { return null; });
  }
  /* The approved items from the Worker: { on, items }. Anything that goes wrong reads as off: nothing shows. */
  function fetchApproved(client, f) {
    f = f || (root.fetch && root.fetch.bind(root));
    if (!f || !client || !client.auth || !client.auth.getSession) return Promise.resolve({ on: false, items: [] });
    var api = (root.VPEnv && root.VPEnv.api) || API;
    return Promise.resolve(client.auth.getSession()).then(function (r) {
      var tok = (r && r.data && r.data.session && r.data.session.access_token) || "";
      if (!tok) return { on: false, items: [] };
      return Promise.resolve(f(api + "/account/whats-new", { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tok }, body: "{}" }))
        .then(function (res) { return (res && res.ok) ? res.json() : null; })
        .then(function (j) { return (j && j.on === true && Array.isArray(j.items)) ? { on: true, items: j.items } : { on: false, items: [] }; });
    }).catch(function () { return { on: false, items: [] }; });
  }
  function load(client, f) {
    return fetchApproved(client, f).then(function (ap) {
      if (!ap.on || !ap.items.length) return { on: ap.on, list: [], catOk: false };
      return fetchCatalogue(f).then(function (cat) { return { on: true, list: merge(cat, ap.items), catOk: !!(cat && Array.isArray(cat.items)) }; });
    });
  }
  /* The console's facts for used_if. Each read that fails is null, so its items are left out. */
  function loadFacts(ctx, client, store, wantScreen) {
    var vid = (ctx && ctx.currentVenueId) || (ctx && ctx.venue && ctx.venue.id) || "";
    var facts = { venueId: vid, settings: (ctx && ctx.settings) || null, screen: null,
                  device: function (k) { try { return store ? store.getItem(k) : null; } catch (e) { return null; } } };
    if (!wantScreen || !client || !client.from || !vid) return Promise.resolve(facts);
    var p;
    try { p = client.from("vp_venue_screen").select("raffles").eq("venue_id", vid).maybeSingle(); } catch (e) { return Promise.resolve(facts); }
    return Promise.resolve(p).then(function (r) {
      if (r && !r.error) facts.screen = r.data || { raffles: [] };   // no row: no raffles
      return facts;
    }, function () { return facts; });
  }

  var _asked = false;
  /* opts: { ctx, client, surface:"console", midGame:function(){...}, doc, store, now, fetch, allHref } */
  function maybeShow(o) {
    o = o || {};
    if (_asked && !o.again) return Promise.resolve(false);   // once per page load
    var ctx = o.ctx || {}, user = ctx.user || {}, store = o.store || root.localStorage, d = o.doc || root.document;
    var now = o.now || Date.now();
    function base(itemsNow) {
      var mid = false; try { mid = !!(o.midGame && o.midGame()); } catch (e) { mid = true; }   // cannot tell: treat as mid-game
      return shouldShow({ surface: o.surface, role: ctx.role, userId: user.id, midGame: mid, now: now,
                          lastShown: seenOf(user.id, user.user_metadata, store).last, items: itemsNow });
    }
    if (!base([1])) return Promise.resolve(false);
    _asked = true;
    return load(o.client, o.fetch).then(function (got) {
      if (!got.list.length) return false;
      if (!got.catOk) return false;   // the builders' list (used_if) did not load: we cannot tell who already uses what, so no pop-up
      var seen = seenOf(user.id, user.user_metadata, store);
      var fresh = unseen(got.list, seen, user.created_at);
      if (!fresh.length) return false;                     // nothing new for this login: no further reads
      return loadFacts(ctx, o.client, store, needsScreen(fresh)).then(function (facts) {
        var list = popupItems(got.list, seen, facts, user.created_at);
        if (!base(list) || !d || !d.body) return false;   // a game may have opened while we read
        markSeen(user.id, list.map(function (it) { return it.id; }), now, user.user_metadata, o.client, store);   // marked as it shows: never twice
        showPopup(d, list, { allHref: (ctx.role === "owner" || ctx.role === "manager") ? (o.allHref || "/app/billing.html#settings") : "" });
        return true;   // painted; it closes on Got it
      });
    }).catch(function () { return false; });
  }

  /* The account page's card: hidden unless WHATS_NEW is on and something is approved.
     opts: { client, doc, card (element), box (element), fetch } */
  function paintAccount(o) {
    o = o || {};
    var d = o.doc || root.document;
    if (!o.card || !o.box) return Promise.resolve(0);
    o.card.hidden = true;
    return load(o.client, o.fetch).then(function (got) {
      if (!got.on || !got.list.length) return 0;
      var n = renderPage(d, o.box, got.list);
      o.card.hidden = !n;
      return n;
    }).catch(function () { return 0; });
  }

  root.VPWhatsNew = {
    GAMES: GAMES, META_KEY: META_KEY, DATA_URL: DATA_URL, WEEK_MS: WEEK_MS,
    seenKey: seenKey, merge: merge, isUsed: isUsed, unseen: unseen, popupItems: popupItems, byGame: byGame, seenOf: seenOf,
    shouldShow: shouldShow, markSeen: markSeen, loadFacts: loadFacts, fetchCatalogue: fetchCatalogue,
    fetchApproved: fetchApproved, load: load, showPopup: showPopup, renderPage: renderPage,
    maybeShow: maybeShow, paintAccount: paintAccount,
    _reset: function () { _asked = false; }
  };
})(typeof window !== "undefined" ? window : this);
