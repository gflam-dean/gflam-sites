/* vp-paperphoto.js -- PAPER TRIVIA MARKED BY PHOTO, THE BAR COMPUTER'S HALF (INBOX 276 F, 371; 13 Nov 2026).

   Dean's design (reports/paper-marking-11nov, the 12 Nov redesign): reusable sheets, teams colour in one box per question, the
   host photographs every sheet on a phone after each round, and the TV holds the answers until every sheet is in. No typed
   scores anywhere. Only for a venue that has switched it on (Game settings, trivia: "Paper answer sheets, marked by photo",
   game_prefs.trivia.paper_photo, OFF unless switched on). With the switch off the console keeps today's paper flow exactly.

   What this file draws, in the trivia console (app/trivia/host.html):
     - SETUP: a venue that has never printed sees one quiet line, "Regulars without a phone? Print answer sheets". After the
       first print: Print answer sheets, tonight's paper teams (sheet number for the host only), + Add a paper team, and
       Scan with your phone (the phone that takes the photos; at phone width there is nothing to scan: Take photos here).
     - THE SPEED BONUS POP-UP the first time a paper team joins a night (228.2), remembered for the venue.
     - THE WAIT at the end of a paper round: sheets in n of m, Photo in / Waiting per team, REVEAL ANSWERS locked until every
       sheet is in, "A team left early?". The TV is kept on PENS DOWN with the count (t:"paperwait").

   Pure parts first (plan, waitModel, speedWords), run under jsc by tools/test-paper-photo-console.js. */
(function (root) {
  "use strict";
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function pad(n){ n = n | 0; return n < 10 ? "0" + n : String(n); }

  /* What to print for a night of `rounds` rounds of `per` questions. {layouts, perTeam, words} or {error}. */
  function plan(rounds, per) {
    rounds = rounds | 0; per = per | 0;
    var S = root.VPPaperSheet;
    var ls = S ? S.layoutsFor(rounds, per) : null;
    if (!(rounds >= 1) || !(per >= 1)) return { error: "Set the rounds and the questions a round first." };
    if (!ls) {
      if (per > 20) return { error: "Paper sheets take up to 20 questions a round. Set " + per + " questions to 20 or fewer, then print." };
      return { error: "Paper sheets take up to 8 rounds of 10 questions, or 4 rounds of 20. Set fewer rounds, then print." };
    }
    var r1 = S.roundsOn(ls[0]), words;
    if (ls.length === 1) words = "Each team gets one sheet with rounds " + r1[0] + " to " + r1[r1.length - 1] + " on it.";
    else { var r2 = S.roundsOn(ls[1]); words = "Each team gets two sheets: rounds " + r1[0] + " to " + r1[r1.length - 1] + ", then rounds " + r2[0] + " to " + r2[r2.length - 1] + " at the break."; }
    return { layouts: ls, perTeam: ls.length, words: words };
  }

  /* The wait panel's model from /host/paper/round's answer. */
  function waitModel(r) {
    r = r || {};
    var teams = Array.isArray(r.teams) ? r.teams : [];
    var rows = teams.map(function (t) {
      return { key: t.key, name: t.name || ("Sheet " + pad(t.no)), no: t.no, state: t.in ? "in" : (t.dropped ? "left" : "waiting") };
    });
    var inN = rows.filter(function (x) { return x.state !== "waiting"; }).length;
    return { rows: rows, "in": inN, of: rows.length, canReveal: rows.length > 0 && inN === rows.length, closed: r.state === "closed",
             missing: rows.filter(function (x) { return x.state === "waiting"; }) };
  }

  /* Dean's words, 228.2. */
  function speedWords(n) {
    n = n | 0 || 1;
    return "Just so you know, there's " + n + " paper team" + (n === 1 ? "" : "s") + " in the room. Speed bonus is off tonight so it's fair for everyone.";
  }

  var api = { plan: plan, waitModel: waitModel, speedWords: speedWords, pad: pad, esc: esc };
  root.VPPaperPhoto = api;
  if (typeof document === "undefined") return;

  /* ---------------------------------------------------------------- the console ---------------------------------------------------------------- */
  var CSS =
    ".ptq{display:flex;align-items:center;gap:8px;font-size:13.5px;color:var(--muted)}" +
    ".ptq a{color:var(--text);font-weight:700;text-decoration:underline;text-decoration-color:var(--pink);text-underline-offset:3px;cursor:pointer}" +
    ".ptteams{display:flex;flex-direction:column;gap:6px;margin:8px 0}" +
    ".ptteam{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:10px;padding:9px 12px;background:var(--ink-3);font-size:14px}" +
    ".ptteam .no{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:12px;color:var(--faint);min-width:26px}" +
    ".ptteam .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text);font-weight:600}" +
    ".ptteam .st{font-family:'Hanken Grotesk',sans-serif;font-weight:700;font-size:12.5px;white-space:nowrap}" +
    ".ptteam .st.in{color:var(--win)}.ptteam .st.waiting{color:var(--muted)}.ptteam .st.left{color:var(--gold)}" +
    ".ptrow2{display:flex;gap:8px;margin-top:8px}.ptrow2 .btn{flex:1}" +
    ".ptstats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:12px}" +
    ".ptstats>div{border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:var(--ink-3)}" +
    ".ptstats .k{font-size:11.5px;color:var(--faint);font-weight:700}.ptstats .v{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:19px;color:var(--text);margin-top:2px;white-space:nowrap}" +
    ".ptunlock{font-size:13px;color:var(--muted);text-align:center;margin-top:8px}" +
    ".ptunlock a{color:var(--pink);font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:3px}" +
    ".ptqr{background:#fff;border-radius:12px;padding:12px;width:220px;height:220px;margin:6px auto 12px}.ptqr svg{display:block;width:100%;height:100%}" +
    ".ptpick{display:flex;flex-direction:column;gap:6px;max-height:44vh;overflow:auto;margin:8px 0}" +
    "@media (max-width:420px){.ptstats{gap:6px}.ptstats .v{font-size:14px;white-space:normal;line-height:1.25}.ptstats>div{padding:8px}}";

  var O = null, state = { teams: [], printed: false, speed: null, loaded: false }, pollT = 0, lastWait = "";

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function css() { if (document.getElementById("ptCss")) return; var s = el("style"); s.id = "ptCss"; s.textContent = CSS; document.head.appendChild(s); }
  function loadScript(src, ok) {
    if (ok()) return Promise.resolve();
    return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = function () { ok() ? res() : rej(new Error("not loaded")); }; s.onerror = function () { rej(new Error("not loaded")); }; document.head.appendChild(s); });
  }
  function needQR() { return loadScript("/app/vendor/qrcode-1.4.4.min.js", function () { return !!(window.QRCode && window.QRCode.create); }); }
  function needSheet() { return loadScript("/app/vp-papersheet.js", function () { return !!window.VPPaperSheet; }); }

  /* A small modal in the console's own look (.vp-modal). body: html; buttons: [[label, cls, fn]]. Returns {box, close, err}. */
  function modal(title, body, buttons) {
    var m = el("div", "vp-modal"), b = el("div", "vp-modal-box");
    b.innerHTML = '<div class="vp-h">' + esc(title) + '</div><div class="vp-copy" style="margin-bottom:12px">' + body + '</div><div class="vp-err"></div>';
    var row = el("div", "vp-row"); row.style.marginTop = "10px";
    var close = function () { if (m.parentNode) m.parentNode.removeChild(m); };
    (buttons || []).forEach(function (x, i) {
      var bt = el("button", "btn big " + (x[1] || "ghost") + (i === 0 ? " vp-grow" : " vp-auto"), esc(x[0])); bt.type = "button";
      bt.addEventListener("click", function () { x[2](close, bt); }); row.appendChild(bt);
    });
    b.appendChild(row); m.appendChild(b); document.body.appendChild(m);
    return { box: b, close: close, err: function (t) { b.querySelector(".vp-err").textContent = t || ""; } };
  }

  function refresh() {
    if (!O || !O.on()) return Promise.resolve();
    return O.post("/host/paper/sheet-state", { venue_id: O.venueId(), session_id: O.sessionId() || undefined }).then(function (r) {
      state.teams = Array.isArray(r.teams) ? r.teams : []; state.printed = r.printed === true; state.speed = r.speed_choice || null; state.loaded = true;
      if (state.speed === "off" && state.teams.length) O.speedOff(true);
      paintSetup();
    }, function () { paintSetup(); });
  }

  function firstLayout() { var p = plan(O.rounds(), O.per()); return (p.layouts && p.layouts[0]) || (O.per() > 10 ? "C" : "A"); }

  function paintSetup() {
    var f = document.getElementById("ptField"); if (!f || !O) return;
    css();
    if (!state.printed) {
      f.innerHTML = '<div class="ptq">Regulars without a phone? <a role="button" tabindex="0" data-a="print">Print answer sheets</a></div>';
    } else {
      var list = state.teams.map(function (t) { return '<div class="ptteam"><span class="no">' + esc(pad(t.no)) + '</span><span class="nm">' + esc(t.name) + '</span></div>'; }).join("");
      var narrow = window.matchMedia && window.matchMedia("(max-width:700px)").matches;
      f.innerHTML = '<label>Paper teams <small style="color:var(--faint);font-weight:400">for regulars without a phone</small></label>' +
        (list ? '<div class="ptteams">' + list + '</div>' : '<div class="note" style="margin:2px 0 8px">No paper teams yet tonight.</div>') +
        '<div class="ptrow2"><button type="button" class="btn ghost" data-a="add">+ Add a paper team</button><button type="button" class="btn ghost" data-a="print">Print answer sheets</button></div>' +
        '<div class="ptrow2"><button type="button" class="btn ghost" data-a="' + (narrow ? "here" : "scan") + '">' + (narrow ? "Take photos here" : "Scan with your phone") + '</button></div>' +
        '<div class="note" style="margin-top:6px">Teams colour in one box per question. After each round, photograph every sheet on your phone; the answers go up once every sheet is in.</div>';
    }
    Array.prototype.forEach.call(f.querySelectorAll("[data-a]"), function (b) {
      var go = function () { act(b.getAttribute("data-a")); };
      b.addEventListener("click", go);
      b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }
  function act(a) {
    if (a === "print") return printDialog();
    if (a === "add") return addDialog();
    if (a === "scan") return scanDialog();
    if (a === "here") return takeHere();
  }

  function printDialog() {
    needSheet().then(function () {
      var rounds = O.rounds(), per = O.per();
      var body = 'How many sheets? Sheets have no date and no venue on them, so print a stack once and keep it behind the bar.' +
        '<div class="two" style="margin-top:12px;gap:10px;display:grid;grid-template-columns:1fr 1fr">' +
        '<div class="field"><label for="ptCount">Sheets</label><input class="vp-bigin" type="number" id="ptCount" min="1" max="60" value="1" inputmode="numeric"></div>' +
        '<div class="field"><label for="ptRounds">Rounds tonight</label><input class="vp-bigin" type="number" id="ptRounds" min="1" max="8" value="' + rounds + '" inputmode="numeric"></div></div>' +
        '<div class="note" id="ptPlan" style="margin-top:6px"></div>';
      var md = modal("Print answer sheets", body, [["Print", "pink", function (close, bt) {
        var n = parseInt(document.getElementById("ptCount").value, 10), rs = parseInt(document.getElementById("ptRounds").value, 10);
        var p = plan(rs, per);
        if (p.error) { md.err(p.error); return; }
        if (!(n >= 1 && n <= 60)) { md.err("Print between 1 and 60 sheets at a time."); return; }
        var w = window.VPPrint ? VPPrint.open("Trivia answer sheets") : null;   // opened inside the tap, so no pop-up blocker
        bt.disabled = true;
        Promise.all([needQR(), O.post("/host/paper/sheets", { venue_id: O.venueId(), count: n, layouts: p.layouts, host: O.hostName() || "" })]).then(function (x) {
          var r = x[1];
          // the pub's own logo for the footer (INBOX 384), read and inked for white paper; none (or unreadable): its name in type
          var lg = (r.logo_url && window.VPPrint && VPPrint.prepLogo) ? VPPrint.prepLogo(r.logo_url) : Promise.resolve(null);
          return lg.then(function (logo) { return { r: r, logo: logo }; }, function () { return { r: r, logo: null }; });
        }).then(function (y) {
          var r = y.r;
          close();
          if (rs !== rounds && O.setRounds) O.setRounds(rs);
          if (!window.VPPrint || !VPPrint.triviaSheets(w, r.sheets || [], { host: r.host || "", venue: r.venue || "", logo: y.logo })) O.error("The print window was blocked. Allow pop-ups for venueplay, then print again.");
          state.printed = true; paintSetup();
        }, function (e) { bt.disabled = false; if (window.VPPrint) VPPrint.fail(w, e.message); md.err(e.message); });
      }], ["Cancel", "ghost", function (close) { close(); }]]);
      var paint = function () { var p = plan(parseInt(document.getElementById("ptRounds").value, 10), per); document.getElementById("ptPlan").textContent = p.error || p.words; };
      document.getElementById("ptRounds").addEventListener("input", paint); paint();
    }, function () { O.error("The sheet printer did not load. Reload the page and try again."); });
  }

  function addDialog(onDone) {
    var body = 'Type the number on their sheet and their team name. Their name goes on the TV like everyone else\'s.' +
      '<div class="field" style="margin-top:12px"><label for="ptNo">Sheet number</label><input class="vp-bigin" type="number" id="ptNo" min="1" max="999" inputmode="numeric"></div>' +
      '<div class="field"><label for="ptName">Team name</label><input type="text" id="ptName" maxlength="40" autocomplete="off"></div>';
    var md = modal("Add a paper team", body, [["Add", "pink", function (close, bt) {
      var no = parseInt(document.getElementById("ptNo").value, 10), name = String(document.getElementById("ptName").value || "").trim();
      if (!(no >= 1 && no <= 999)) { md.err("Type the sheet number printed on the sheet."); return; }
      if (!name) { md.err("Type their team name."); return; }
      bt.disabled = true;
      O.ensureSession().then(function () {
        return O.post("/host/paper/team", { session_id: O.sessionId(), no: no, layout: firstLayout(), name: name, round_size: O.per(), round: O.nightRound() });
      }).then(function (r) {
        close();
        return refresh().then(function () {
          if (r && r.state === "added") {
            if (r.first_team && !r.speed_choice && O.speedOn()) speedPopup();
            else if (r.speed_choice === "off") O.speedOff(true);
          }
          if (onDone) onDone();
        });
      }, function (e) { bt.disabled = false; md.err(e.message); });
    }], ["Cancel", "ghost", function (close) { close(); }]]);
    setTimeout(function () { try { document.getElementById("ptNo").focus(); } catch (e) {} }, 30);
  }

  function speedPopup() {
    modal("Speed bonus", esc(speedWords(Math.max(1, state.teams.length))), [
      ["OK", "pink", function (close) { O.speedOff(true); O.post("/host/paper/speed", { venue_id: O.venueId(), choice: "off" }).catch(function () {}); close(); }],
      ["Keep speed bonus on", "ghost", function (close) { O.speedOff(false); O.post("/host/paper/speed", { venue_id: O.venueId(), choice: "keep" }).catch(function () {}); close(); }]
    ]);
  }

  function scanDialog() {
    O.ensureSession().then(function () {
      return Promise.all([needQR(), O.post("/host/paper/handoff", { session_id: O.sessionId() })]);
    }).then(function (x) {
      var r = x[1];
      var svg = window.VPPrint && VPPrint.qrSvg ? VPPrint.qrSvg(String(r.url || "")) : "";
      modal("Scan with your phone", '<div class="ptqr">' + svg + '</div>Point your phone\'s camera at this code. It opens <b>Mark paper sheets</b> in tonight\'s game. ' +
        'Neither device signs the other out. The code works once, for the next 10 minutes.', [["Done", "pink", function (close) { close(); }]]);
    }, function (e) { O.error(e.message); });
  }
  function takeHere() {
    O.ensureSession().then(function () { window.location.href = "/app/trivia/mark?s=" + encodeURIComponent(O.sessionId()); }, function (e) { O.error(e.message); });
  }

  /* ---- the wait at the end of a round ---- */
  var waitR = null;
  function startWait() {
    waitR = { round: O.round(), model: waitModel({}), busy: false, err: "" };
    lastWait = "";
    poll();
  }
  function stopWait() { if (pollT) { clearTimeout(pollT); pollT = 0; } waitR = null; }
  function poll() {
    if (pollT) { clearTimeout(pollT); pollT = 0; }
    if (!waitR || !O) return;
    O.post("/host/paper/round", { game_id: O.gameId(), round: waitR.round, action: "status" }).then(function (r) { setModel(r); }, function () {}).then(function () {
      if (waitR) pollT = setTimeout(poll, 3000);
    });
  }
  function setModel(r) {
    if (!waitR) return;
    waitR.model = waitModel(r);
    var key = waitR.model["in"] + "/" + waitR.model.of;
    if (key !== lastWait) { lastWait = key; O.bcast({ t: "paperwait", round: O.nightRound(), rounds: O.rounds(), "in": waitR.model["in"], of: waitR.model.of, host: O.hostName() || "" }); }
    O.repaint();
  }
  function renderWait(body) {
    css();
    var m = waitR ? waitR.model : waitModel({});
    var w = el("div", "qwrap");
    var stats = '<div class="ptstats"><div><div class="k">Round</div><div class="v">' + O.nightRound() + ' of ' + O.rounds() + '</div></div>' +
      '<div><div class="k">Paper sheets in</div><div class="v">' + m["in"] + ' of ' + m.of + '</div></div>' +
      '<div><div class="k">Phone teams</div><div class="v">' + O.phoneTeams() + ' locked</div></div></div>';
    var rows = m.rows.map(function (t) {
      return '<div class="ptteam"><span class="no">' + esc(pad(t.no)) + '</span><span class="nm">' + esc(t.name) + '</span><span class="st ' + t.state + '">' +
        (t.state === "in" ? "Photo in" : (t.state === "left" ? "Left early, 0 this round" : "Waiting")) + '</span></div>';
    }).join("");
    w.innerHTML = stats + '<div class="note" style="margin:0 0 6px">The phone is taking photos. The TV says Pens down until you reveal.</div><div class="ptteams">' + rows + '</div>';
    body.appendChild(w);
    var rb = el("button", "btn pink big", "Reveal answers"); rb.type = "button"; rb.style.width = "100%";
    rb.disabled = !m.canReveal || (waitR && waitR.busy);
    if (rb.disabled) rb.style.opacity = ".45";
    rb.addEventListener("click", reveal);
    body.appendChild(rb);
    // the moment every sheet is in, bring Reveal answers into view (the console's own settings sit above this panel)
    if (m.canReveal && waitR && !waitR.shown) { waitR.shown = true; setTimeout(function () { try { rb.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (e) {} }, 30); }
    var u = el("div", "ptunlock", (m.canReveal ? "Every sheet is in." : "Unlocks when every sheet is photographed.") + ' <a role="button" tabindex="0" data-a="left">A team left early?</a>');
    body.appendChild(u);
    var l2 = el("div", "ptrow2", '<button type="button" class="btn ghost" data-a="add">+ Add a paper team</button><button type="button" class="btn ghost" data-a="scan">Scan with your phone</button>');
    body.appendChild(l2);
    if (waitR && waitR.err) body.appendChild(el("div", "vp-err", esc(waitR.err)));
    Array.prototype.forEach.call(body.querySelectorAll("[data-a]"), function (b) {
      b.addEventListener("click", function () {
        var a = b.getAttribute("data-a");
        if (a === "left") leftDialog(); else if (a === "add") addDialog(poll); else if (a === "scan") scanDialog();
      });
    });
  }
  function leftDialog() {
    var m = waitR ? waitR.model : waitModel({});
    var opts = m.rows.filter(function (t) { return t.state === "waiting"; });
    if (!opts.length) { O.error("Every sheet is in."); return; }
    var md = modal("A team left early?", "Pick the team. They get 0 for this round, so the night can carry on.<div class=\"ptpick\">" +
      opts.map(function (t) { return '<button type="button" class="btn ghost" data-k="' + esc(t.key) + '">' + esc(pad(t.no)) + "  " + esc(t.name) + "</button>"; }).join("") + "</div>",
      [["Cancel", "ghost", function (close) { close(); }]]);
    Array.prototype.forEach.call(md.box.querySelectorAll("[data-k]"), function (b) {
      b.addEventListener("click", function () {
        b.disabled = true;
        O.post("/host/paper/round", { game_id: O.gameId(), round: waitR.round, action: "drop", team: b.getAttribute("data-k") }).then(function (r) { md.close(); setModel(r); }, function (e) { b.disabled = false; md.err(e.message); });
      });
    });
  }
  function reveal() {
    if (!waitR || waitR.busy) return;
    waitR.busy = true; waitR.err = ""; O.repaint();
    var round = waitR.round;
    O.post("/host/paper/round", { game_id: O.gameId(), round: round, action: "close" }).then(function (r) {
      stopWait();
      O.revealed(r);
    }, function (e) {
      if (!waitR) return;
      waitR.busy = false; waitR.err = e.message; O.repaint(); poll();
    });
  }

  api.init = function (o) { O = o; css(); };
  api.refresh = refresh;
  api.paintSetup = paintSetup;
  api.teamCount = function () { return state.teams.length; };
  api.startWait = startWait;
  api.stopWait = stopWait;
  api.waiting = function () { return !!waitR; };
  api.renderWait = renderWait;
  api._state = state;
  api._setModel = function (r) { if (!waitR) waitR = { round: 1, model: waitModel({}), busy: false, err: "" }; setModel(r); };
})(typeof window !== "undefined" ? window : this);
