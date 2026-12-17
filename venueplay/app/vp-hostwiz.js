/* vp-hostwiz.js -- THE HOST'S FIRST-RUN SET-UP (Dean, 16 Dec 2026: "set up wizard for hosts?"; builds/host-wizard-on-r9-16dec.md).
   A new trivia host signs up at /host-signup and lands on the host page (/app/host-plan.html) with nothing on it yet. This
   walks them through six steps, on that page, with the host plan's own routes only (no migration of its own):
     1 your name on the TV (Hosted by) and a logo        /host-plan/brand-save, the page's own logo row
     2 your first venue: find it, or a new pub           /host-plan/venue-find
     3 the games, the teams and the price                /host-plan/venue-add or /host-plan/pub-new
     4 the same trivia rounds and questions at each venue? (Dean, 17 Dec 2026)   /host-plan/trivia-same
     5 the venue TV: venueplay.com.au/tv and the screen code (never a /tv?venue= link)
     6 a sample round, the host screen, paper answer sheets
   WHO SEES IT: the owner of a host plan that can be changed (active or setting up; never paused, never a team host), with no
   venue on the plan and none taken off this month, who has not skipped or finished it. A load that finds a venue marks it
   finished and shows nothing, so it is never shown again once a venue exists; the one exception is steps 4 to 6 straight
   after its OWN add, in the same page view (kept in memory only).
   THE PRICE is the Worker's: the rate_cents the venue lookup answers with (and the price the Worker sends back when it
   changed). No rate in hand, no price line and no Add button. "Billed a month ahead" as /hosts and the page say it. "Your
   first month is free" (as /hosts) ONLY while it is still ahead (review 16 Dec S1): the plan not started (host.plan_on not
   true), or the card's free_until still to come when /host-plan/me sends card_billing. A plan that started months ago never
   hears it.
   RESUMING: this browser keeps only { step, skipped, done } under vpHostWiz.<a hash of the host's name>, never anything
   typed. Step 3 resumes at step 2 (the lookup is not kept). Every read and write of storage is in a try.
   Text only (textContent), never HTML from a string. No em dashes, lowercase venueplay, trivia before musical bingo. */
(function (root) {
  "use strict";
  var KEY = "vpHostWiz.";
  var GAMES = [["trivia", "Trivia"], ["musical", "Musical bingo"]];   // trivia first, always
  var TV_ADDRESS = "venueplay.com.au/tv";
  var WORDS = {
    head: "Let's get you set up",
    lede: "Six quick steps to your first night. Skip any of them and come back to it on this page.",
    skipAll: "Skip set-up, I'll do it myself",
    stepOf: "Step {n} of 6",
    back: "Back",
    skip: "Skip this step",
    next: "Next",
    t1: "Your name on the TV",
    p1: "It shows as Hosted by during your games, at every venue you run. Add your logo too if you like.",
    nameLabel: "Your name or business name",
    nameNone: "Put in the name to show on the TV.",
    save1: "Save and next",
    t2: "Add your first venue",
    p2: "Find the pub or club you host at: type its name and suburb or postcode, or the code on its TV.",
    find: "Find it",
    findNone: "Type the venue's name or the code on its TV.",
    pickThis: "Next: games and teams",
    newHead: "Add it as a new pub",
    t3: "Games and teams",
    p3: "Pick the games you run at {venue} and the number of teams to set it for. Your bill follows the team count, and you can change it later on this page.",
    noRate: "We could not read the price just now. Go back and find the venue again.",
    price: "{n} x {rate} = {total} a month, billed a month ahead. Nothing is charged now.",
    priceFree: "{n} x {rate} = {total} a month, billed a month ahead. Your first month is free, and nothing is charged now.",
    addNew: "Add this pub",
    addFound: "Add {venue}",
    pickGame: "Pick trivia, musical bingo or both.",
    tq: "Trivia rounds and questions",
    pq: "Do you run the same number of rounds and questions at each of your venues?",
    yes: "Yes",
    no: "No",
    roundsLabel: "Rounds a night",
    countLabel: "Questions a round",
    pqYes: "We set these now at every venue on your plan where you run trivia, and at each one you add later. You can still change one venue in its Game settings.",
    pqBad: "Rounds a night is a number from 1 to 20, and questions a round from 1 to 100.",
    saveQ: "Save and next",
    t4: "Put the venue TV on",
    p4code: "On the venue TV's web browser, open {tv} and type the screen code {code}. The TV then follows your host screen.",
    p4none: "On the venue TV's web browser, open {tv} and type the venue's screen code. It is beside Screen code on your host screen.",
    p4asked: "Once {venue} adds you as its host: on its TV's web browser, open {tv} and type the venue's screen code. It is beside Screen code on your host screen.",
    p4first: "Once your first venue is on your plan: on its TV's web browser, open {tv} and type the venue's screen code. It is beside Screen code on your host screen.",
    p4wait: "Once {venue} is on your plan: on its TV's web browser, open {tv} and type the venue's screen code. It is beside Screen code on your host screen.",
    t5: "Try it before your first night",
    p5wait: "Once your first venue is on your plan, you can play a 5 question sample round of trivia there before your first night. It is a demo: it is never billed and does not use your night that week.",
    p5: "Play a 5 question sample round of trivia at your venue. It is a demo: it is never billed and does not use your night that week.",
    tryIt: "Try a sample round",
    hostScreen: "Open the host screen",
    paper: "Regulars without a phone? On the host screen, open trivia and tap Print answer sheets, for up to 10 teams a night.",
    finish: "Finish",
    blip: "That did not go through. Try again."
  };
  var ROUNDS = [1, 20, 3], COUNT = [1, 100, 10];   // lowest, highest, first shown: the trivia Game settings' own (vp-setup-help.js; the game Worker's limits)
  var S = { same: null, rounds: ROUNDS[2], qcount: COUNT[2], live: false, step: 1, host: "", rate: null, found: null, sent: null, pub: null, reqId: "", added: null, games: ["trivia"], count: 10, msg: "", msgBad: false };

  function doc() { return root.document; }
  function el(tag, cls, text) { var e = doc().createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function say(t, o) { return String(t).replace(/\{(\w+)\}/g, function (m, k) { return o && o[k] != null ? String(o[k]) : m; }); }
  function money(c) { return "$" + (c / 100).toFixed(2); }
  function teams(n) { return n + (n === 1 ? " team" : " teams"); }

  /* ---- this browser's note of where they got to: { step, skipped, done } and nothing else ---- */
  function keyFor(name) { var s = String(name || ""), h = 5381; for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return KEY + h.toString(36); }
  function read(name) {
    try { var t = root.localStorage.getItem(keyFor(name)); var o = t ? JSON.parse(t) : null; return (o && typeof o === "object") ? o : {}; }
    catch (e) { return {}; }
  }
  function write(name, o) {
    var keep = { step: o.step | 0, skipped: o.skipped === true, done: o.done === true };
    try { root.localStorage.setItem(keyFor(name), JSON.stringify(keep)); } catch (e) {}
  }
  function resumeAt(n) { n = n | 0; return n === 3 ? 2 : (n >= 1 && n <= 6 ? n : 1); }

  /* ---- who sees it ---- */
  function eligible(j) {
    if (!j || j.error || !j.host) return false;
    if (j.me && j.me.role === "team") return false;
    return j.host.status === "active" || j.host.status === "pending";
  }
  /* the first month is still ahead: from what /host-plan/me already sends, no route of its own (review 16 Dec S1) */
  function firstFree(j) {
    var cb = j && j.card_billing, fu = cb && String(cb.free_until || "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(fu || "")) return fu > new Date(Date.now() + 10 * 36e5).toISOString().slice(0, 10);   // Brisbane today
    return !!(j && j.host && j.host.plan_on !== true);
  }
  function hadVenue(j) { return (Array.isArray(j.venues) && j.venues.length > 0) || (Array.isArray(j.left_on_bill) && j.left_on_bill.length > 0); }

  /* render(j, deps): the wizard's card for this /host-plan/me answer, or null (the page then shows itself as before).
     deps: { api(path, body) -> Promise, load(), again(), logoRow(brand), newRequestId() } from host-plan.html. */
  function render(j, deps) {
    if (!eligible(j)) { S.live = false; return null; }
    var name = j.host.trading_name || "";
    var saved = read(name);
    if (hadVenue(j)) {
      // a venue exists: never again, except steps 4 to 6 straight after this wizard's own add, in this page view
      if (!(S.live && S.step >= 4 && S.host === name)) { S.live = false; if (!saved.done) write(name, { done: true }); return null; }
    } else if (!S.live || S.host !== name) {
      if (saved.done || saved.skipped) { S.live = false; return null; }
      S.live = true; S.host = name; S.step = resumeAt(saved.step); S.found = null; S.pub = null; S.added = null; S.msg = "";
    }
    var card = el("div", "card"); card.id = "hpWiz";
    paint(card, j, deps);
    return card;
  }

  function go(card, j, deps, n) {
    S.step = n; S.msg = ""; S.msgBad = false;
    if (n !== 3) write(S.host, { step: n });
    paint(card, j, deps);
  }
  function goSay(card, j, deps, n, words) { S.step = n; write(S.host, { step: n }); S.msg = words || ""; S.msgBad = false; paint(card, j, deps); S.msg = ""; }
  function skipAll(deps) { S.live = false; write(S.host, { step: S.step, skipped: true }); if (deps.again) deps.again(); }
  function finish(deps) { S.live = false; write(S.host, { done: true }); if (deps.again) deps.again(); }
  /* "Set up step by step" on the page's welcome card, after a Skip: back where they were. */
  function reopen(name, deps) { var o = read(name); write(name, { step: resumeAt(o.step) }); S.live = false; if (deps && deps.again) deps.again(); }
  function skipped(name) { return read(name).skipped === true; }

  function btn(text, cls, on) { var b = el("button", cls || "btn", text); b.type = "button"; b.onclick = on; return b; }
  function msgLine() { var m = el("div", S.msg ? (S.msgBad ? "msg bad" : "msg good") : "msg", S.msg || ""); m.setAttribute("data-wiz-msg", ""); return m; }
  function row() { return el("div", "row"); }
  function field(label, value, max) {
    var f = el("div", "row"), l = el("label", "lab", label), i = el("input"); i.type = "text"; i.maxLength = max || 80; i.value = value || "";
    i.setAttribute("aria-label", label); f.appendChild(l); f.appendChild(i); f._in = i; return f;
  }
  function busy(b, on) { if (b) b.disabled = on; }

  function paint(card, j, deps) {
    card.textContent = "";
    card.setAttribute("data-wiz-step", String(S.step));
    card.appendChild(el("p", "hello", WORDS.head));
    card.appendChild(el("p", "lede", WORDS.lede));
    card.appendChild(el("div", "lab", say(WORDS.stepOf, { n: S.step })));
    var box = el("div"); box.setAttribute("data-wiz-body", ""); card.appendChild(box);
    ({ 1: one, 2: two, 3: three, 4: same, 5: four, 6: five })[S.step](box, card, j, deps);
    if (S.step < 5) { var r = row(); r.appendChild(btn(WORDS.skipAll, "btn ghost", function () { skipAll(deps); })); r.lastChild.setAttribute("data-wiz-skipall", ""); card.appendChild(r); }
  }

  /* 1. YOUR NAME ON THE TV: the page's own brand-save, then its own logo row (optional). */
  function one(box, card, j, deps) {
    /* NEVER ASK TWICE (12 Dec 2026; Release 10 gate, 17 Dec 2026): step 1 IS the page's TV name card while the set-up shows,
       marked as the page marks its own (data-hp-brand), so the name from sign-up is on the page, filled in, for a new host. */
    box.setAttribute("data-hp-brand", "");
    box.appendChild(el("h2", null, WORDS.t1));
    box.appendChild(el("p", "note", WORDS.p1));
    var f = field(WORDS.nameLabel, String((j.brand && j.brand.name) || j.host.trading_name || "").slice(0, 32), 32);
    box.appendChild(f);
    if (deps.logoRow) box.appendChild(deps.logoRow(j.brand));
    var m = msgLine(), r = row();
    var save = btn(WORDS.save1, "btn", function () {
      var v = String(f._in.value || "").trim();
      if (!v) { m.className = "msg bad"; m.textContent = WORDS.nameNone; return; }
      busy(save, true);
      return deps.api("/host-plan/brand-save", { name: v }).then(function (a) {
        busy(save, false);
        if (!a || a.error) { m.className = "msg bad"; m.textContent = (a && a.error) || WORDS.blip; return; }
        j.brand = { name: (a.brand && a.brand.name) || v, logo_url: (j.brand && j.brand.logo_url) || "" };
        go(card, j, deps, 2);
      });
    });
    save.setAttribute("data-wiz-go", "");
    r.appendChild(save); r.appendChild(btn(WORDS.skip, "btn ghost", function () { go(card, j, deps, 2); }));
    box.appendChild(r); box.appendChild(m);
  }

  /* 2. YOUR FIRST VENUE: the Worker's own lookup. The rate it answers with is the only price step 3 shows. */
  function two(box, card, j, deps) {
    box.appendChild(el("h2", null, WORDS.t2));
    box.appendChild(el("p", "note", WORDS.p2));
    var q = field("Venue", S.sent ? S.sent.venue : "", 120), w = field("Where", S.sent ? S.sent.place : "", 60);
    q._in.placeholder = "Venue name or TV code"; w._in.placeholder = "Suburb or postcode";
    var out = el("div"), m = msgLine(); out.setAttribute("data-wiz-found", "");
    var find = btn(WORDS.find, "btn", function () {
      m.className = "msg"; m.textContent = ""; out.textContent = "";
      if (!String(q._in.value || "").trim()) { m.className = "msg bad"; m.textContent = WORDS.findNone; return; }
      busy(find, true);
      var sent = { venue: q._in.value, place: w._in.value };
      return deps.api("/host-plan/venue-find", sent).then(function (a) {
        busy(find, false);
        if (!a || a.error) { m.className = "msg bad"; m.textContent = (a && a.error) || WORDS.blip; return; }
        S.rate = (typeof a.rate_cents === "number" && a.rate_cents > 0) ? a.rate_cents : null;
        S.sent = sent;
        if (a.found) {
          out.appendChild(el("p", "total", a.name || "That venue"));
          if (a.words) out.appendChild(el("p", "note", a.words));
          if (a.can === "held") {
            out.appendChild(btn(WORDS.pickThis, "btn", function () { S.found = { name: a.name || "That venue" }; S.pub = null; go(card, j, deps, 3); }));
            out.lastChild.setAttribute("data-wiz-go", "");
          } else if (a.can === "own") {
            var ask = btn("Ask " + (a.name || "That venue") + " to add me", "btn", function () {
              busy(ask, true);
              return deps.api("/host-plan/venue-add", sent).then(function (r) {
                busy(ask, false);
                if (!r || r.error) { m.className = "msg bad"; m.textContent = (r && r.error) || WORDS.blip; return; }
                S.added = { name: a.name || "That venue", waiting: true, asked: true };
                goSay(card, j, deps, 4, r.words || "");
              });
            });
            ask.setAttribute("data-wiz-ask", ""); out.appendChild(ask);
          }
          return;
        }
        S.pub = null; S.reqId = "";   // a new lookup is a new pub form, with its own request id (the page's own rule)
        out.appendChild(el("p", "note", a.words || "We could not find that venue on venueplay."));
        out.appendChild(newPub(card, j, deps, sent));
      });
    });
    find.setAttribute("data-wiz-find", "");
    box.appendChild(q); box.appendChild(w);
    var r = row(); r.appendChild(find); r.appendChild(btn(WORDS.back, "btn ghost", function () { go(card, j, deps, 1); })); r.appendChild(btn(WORDS.skip, "btn ghost", function () { go(card, j, deps, 4); }));
    box.appendChild(r); box.appendChild(m); box.appendChild(out);
    // Back from step 3 (the Worker refused a detail): the same pub form, as they typed it, and the same request id
    if (S.pub && S.sent) out.appendChild(newPub(card, j, deps, S.sent));
  }
  function newPub(card, j, deps, sent) {
    var wrap = el("div"); wrap.setAttribute("data-wiz-newpub", "");
    wrap.appendChild(el("h2", null, WORDS.newHead));
    var wh = String(sent.place || "").trim(), pc = /^\d{4}$/.test(wh) ? wh : "", was = S.pub || {};
    var fn = field("Name", was.name != null ? was.name : sent.venue, 120), fs = field("Suburb", was.suburb != null ? was.suburb : (pc ? "" : wh), 60), fp = field("Postcode", was.postcode != null ? was.postcode : pc, 4);
    fp._in.inputMode = "numeric";
    var kr = row(), kind = el("select"); kind.setAttribute("aria-label", "Pub or club");
    [["pub", "Pub"], ["club", "Club"]].forEach(function (k) { var o = el("option", null, k[1]); o.value = k[0]; kind.appendChild(o); });
    kr.appendChild(el("span", "lab", "Pub or club")); kr.appendChild(kind);
    if (was.kind === "club") kind.value = "club";
    var fc = field("Contact", was.contact_name || "", 80), fe = field("Their email", was.contact_email || "", 200);
    fc._in.placeholder = "The manager or owner"; fe._in.type = "email"; fe._in.placeholder = "We tell them you added the pub";
    var next = btn(WORDS.pickThis, "btn", function () {
      S.pub = { name: fn._in.value, suburb: fs._in.value, postcode: fp._in.value, kind: kind.value, contact_name: fc._in.value, contact_email: fe._in.value };
      if (!S.reqId) S.reqId = deps.newRequestId ? deps.newRequestId() : "";   // one request id per pub (the page's own rule)
      S.found = { name: String(fn._in.value || "").trim() || "your pub" };
      go(card, j, deps, 3);
    });
    next.setAttribute("data-wiz-go", "");
    [fn, fs, fp, kr, fc, fe, next].forEach(function (x) { wrap.appendChild(x); });
    return wrap;
  }

  /* 3. THE GAMES, THE TEAMS AND THE PRICE (the Worker's rate only), then the add itself. */
  function three(box, card, j, deps) {
    if (!S.found) { go(card, j, deps, 2); return; }
    var venue = S.found.name;
    box.appendChild(el("h2", null, WORDS.t3));
    box.appendChild(el("p", "note", say(WORDS.p3, { venue: venue })));
    var gr = row(); gr.appendChild(el("span", "lab", "Games"));
    GAMES.forEach(function (x) {
      var lab = el("label", "chk"), b = el("input"); b.type = "checkbox"; b.checked = S.games.indexOf(x[0]) >= 0; b.setAttribute("data-wiz-game", x[0]);
      b.onchange = function () { S.games = GAMES.map(function (y) { return y[0]; }).filter(function (k) { return k === x[0] ? b.checked : S.games.indexOf(k) >= 0; }); };
      lab.appendChild(b); lab.appendChild(doc().createTextNode(x[1])); gr.appendChild(lab);
    });
    box.appendChild(gr);
    var tr = row(), st = el("div", "step"), minus = btn("\u2212", "", null), val = el("span", null, String(S.count)), plus = btn("+", "", null);
    minus.className = ""; plus.className = "";
    minus.setAttribute("aria-label", "One team fewer"); plus.setAttribute("aria-label", "One team more");
    var price = el("p", "note"); price.setAttribute("data-hp-price", "");
    function repaint() { val.textContent = String(S.count); price.textContent = S.rate ? say(firstFree(j) ? WORDS.priceFree : WORDS.price, { n: teams(S.count), rate: money(S.rate), total: money(S.count * S.rate) }) : WORDS.noRate; }
    minus.onclick = function () { if (S.count > 1) { S.count--; repaint(); } };
    plus.onclick = function () { if (S.count < 500) { S.count++; repaint(); } };
    st.appendChild(minus); st.appendChild(val); st.appendChild(plus);
    tr.appendChild(el("span", "lab", "Teams")); tr.appendChild(st);
    box.appendChild(tr); box.appendChild(price); repaint();
    var m = msgLine(), r = row();
    var add = btn(S.pub ? WORDS.addNew : say(WORDS.addFound, { venue: venue }), "btn", function () {
      if (!S.rate) { m.className = "msg bad"; m.textContent = WORDS.noRate; return; }
      if (!S.games.length) { m.className = "msg bad"; m.textContent = WORDS.pickGame; return; }
      var plan = { games: S.games.slice(), team_count: S.count, nights: [], price_cents: S.count * S.rate };
      var path = S.pub ? "/host-plan/pub-new" : "/host-plan/venue-add";
      var body = S.pub ? Object.assign({}, S.pub, { request_id: S.reqId }, plan) : Object.assign({}, S.sent, plan);
      busy(add, true);
      return deps.api(path, body).then(function (a) {
        busy(add, false);
        // THE PRICE CHANGED: the Worker's own price for these teams is taken and shown, ready to tap again (as the page does)
        if (a && a.error && typeof a.price_cents === "number" && a.price_cents > 0) { S.rate = a.price_cents / S.count; repaint(); }
        if (!a || a.error) { m.className = "msg bad"; m.textContent = (a && a.error) || WORDS.blip; return; }
        S.added = { name: a.name || venue, waiting: a.outcome !== "added" && a.outcome !== "yours" };
        S.reqId = "";
        if (!S.added.waiting && deps.load) { S.step = 4; write(S.host, { step: 4 }); S.msg = a.words || ""; S.msgBad = false; deps.load(); return; }   // the page reloads with the venue; steps 4 to 6 follow here
        goSay(card, j, deps, 4, a.words || "");
      });
    });
    add.setAttribute("data-wiz-add", "");
    if (!S.rate) add.disabled = true;
    r.appendChild(add); r.appendChild(btn(WORDS.back, "btn ghost", function () { go(card, j, deps, 2); }));
    box.appendChild(r); box.appendChild(m);
  }

  /* 4. THE SAME TRIVIA ROUNDS AND QUESTIONS AT EACH VENUE? (Dean, 17 Dec 2026.) Yes: rounds a night and questions a round,
     asked once, and the Worker sets them at every venue on the plan where the host runs the trivia, and at each venue added
     later (/host-plan/trivia-same; the keys and limits of the venue's own Game settings). No: the Worker forgets any earlier
     Yes, and each venue is set in its Game settings as now. Skip: nothing is sent. */
  function same(box, card, j, deps) {
    box.appendChild(el("h2", null, WORDS.tq));
    if (S.msg) { box.appendChild(msgLine()); S.msg = ""; }
    box.appendChild(el("p", "note", WORDS.pq));
    var m = msgLine(), r = row();
    function send(body, b) {
      busy(b, true);
      return deps.api("/host-plan/trivia-same", body).then(function (a) {
        busy(b, false);
        if (!a || a.error || a.ok !== true) { m.className = "msg bad"; m.textContent = (a && a.error) || WORDS.blip; return; }
        go(card, j, deps, 5);
      });
    }
    var y = btn(WORDS.yes, S.same === true ? "btn" : "btn ghost", function () { S.same = true; paint(card, j, deps); });
    var n = btn(WORDS.no, "btn ghost", function () { S.same = false; return send({ same: false }, n); });
    y.setAttribute("data-wiz-same", "yes"); n.setAttribute("data-wiz-same", "no");
    r.appendChild(y); r.appendChild(n); box.appendChild(r);
    if (S.same === true) {
      var fr = field(WORDS.roundsLabel, String(S.rounds), 2), fq = field(WORDS.countLabel, String(S.qcount), 3);
      fr._in.inputMode = "numeric"; fq._in.inputMode = "numeric";
      fr._in.setAttribute("data-wiz-rounds", ""); fq._in.setAttribute("data-wiz-count", "");
      box.appendChild(fr); box.appendChild(fq);
      box.appendChild(el("p", "note", WORDS.pqYes));
      var r2 = row(), save = btn(WORDS.saveQ, "btn", function () {
        var nr = whole(fr._in.value), nq = whole(fq._in.value);
        if (!(nr >= ROUNDS[0] && nr <= ROUNDS[1] && nq >= COUNT[0] && nq <= COUNT[1])) { m.className = "msg bad"; m.textContent = WORDS.pqBad; return; }
        S.rounds = nr; S.qcount = nq;
        return send({ same: true, rounds: nr, count: nq }, save);
      });
      save.setAttribute("data-wiz-go", "");
      r2.appendChild(save); box.appendChild(r2);
    }
    var r3 = row(); r3.appendChild(btn(WORDS.skip, "btn ghost", function () { go(card, j, deps, 5); })); box.appendChild(r3);
    box.appendChild(m);
  }
  function whole(v) { v = String(v == null ? "" : v).trim(); return /^\d{1,3}$/.test(v) ? parseInt(v, 10) : NaN; }

  /* 5. THE TV: the bare address and the venue's own screen code (the console's "Screen code"), never a /tv?venue= link. */
  function codeFor(j) {
    var vs = Array.isArray(j.venues) ? j.venues : [], want = S.added && S.added.name, v = null;
    for (var i = 0; i < vs.length; i++) if (want && vs[i].name === want) v = vs[i];
    if (!v && vs.length === 1) v = vs[0];
    var c = v && v.screen_code;
    return (typeof c === "string" && /^[A-Za-z0-9]{4,10}$/.test(c)) ? c.toUpperCase() : "";
  }
  function four(box, card, j, deps) {
    box.appendChild(el("h2", null, WORDS.t4));
    if (S.msg) { box.appendChild(msgLine()); S.msg = ""; }
    var code = codeFor(j), waiting = !hadVenue(j);
    var p = el("p", "note", waiting ? (S.added ? say(S.added.asked ? WORDS.p4asked : WORDS.p4wait, { venue: S.added.name, tv: TV_ADDRESS }) : say(WORDS.p4first, { tv: TV_ADDRESS }))
      : code ? say(WORDS.p4code, { tv: TV_ADDRESS, code: code }) : say(WORDS.p4none, { tv: TV_ADDRESS }));
    p.setAttribute("data-wiz-tv", ""); box.appendChild(p);
    var r = row(), n = btn(WORDS.next, "btn", function () { go(card, j, deps, 6); }); n.setAttribute("data-wiz-go", "");
    r.appendChild(n); box.appendChild(r);
  }

  /* 6. TRY IT: the try-it demo (a demo session: never billed, never the week), the host screen, the paper sheets. */
  function five(box, card, j, deps) {
    box.appendChild(el("h2", null, WORDS.t5));
    /* the demo and the host screen need a venue on the plan (no venue: /app sends a host back here, try.html asks to sign in) */
    if (!hadVenue(j)) box.appendChild(el("p", "note", WORDS.p5wait));
    else {
      box.appendChild(el("p", "note", WORDS.p5));
      var r = row(), t = el("a", "btn", WORDS.tryIt), h = el("a", "btn ghost", WORDS.hostScreen);
      t.href = "/app/try.html"; h.href = "/app/"; t.setAttribute("data-wiz-try", ""); h.setAttribute("data-wiz-host", "");
      r.appendChild(t); r.appendChild(h); box.appendChild(r);
    }
    var pp = el("p", "note", WORDS.paper); pp.setAttribute("data-wiz-paper", ""); box.appendChild(pp);
    var r2 = row(), f = btn(WORDS.finish, "btn", function () { finish(deps); }); f.setAttribute("data-wiz-finish", "");
    r2.appendChild(f); box.appendChild(r2);
  }

  root.VPHostWiz = { render: render, reopen: reopen, skipped: skipped, WORDS: WORDS, _state: S, _key: keyFor };
})(typeof window !== "undefined" ? window : this);
