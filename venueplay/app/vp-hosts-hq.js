/* ============================================================================
   HQ > HOSTS: THE HOST PLAN (host-build-30nov.md Job 2 "HQ tab buttons for the vph routes"; migration 235).
   Loaded by app/hq.html with one line, like the help desk: this file adds its own tab and its own pane.

   A trivia host or trivia company pays for the venues it runs that are NOT on venueplay. HQ sees every host here and
   uses the Worker's own routes (POST /admin/host-plan/*, owner or accounts only; the Worker decides who may):
     list         every host, their venues, team counts and bills
     host-save    a host's status (pending, active, paused) and details
     manual-billing  the hand-billing switch (plan_on): HQ bills this host by hand and records the bills here. A paused
                  host has no button (the Worker leaves it as it is), nor does a host still setting up (it must be Live
                  first); with it off, Record a bill is not offered
     venue-link   put a venue on a host's plan (the Worker refuses a venue with its own account or group, and says the
                  next step; migration 247: the venue is then billed by that host, the database allows one payer only)
     venue-access Give access: the host's login runs the games at that venue
     host-add     Add host: HQ makes the host account (and their sign-in by mobile) for someone who asked to be set up.
                  Setting up to start; nothing is sent to them
     venue-shell  Add a pub for this host: a pub that is not on venueplay is made, billed by this host (migration 247), and
                  put on their plan in the same tap. Real or test is always asked, and every make is asked on the page
                  first. A retry of the same form (its request id) never makes a second venue
     venue-end    take a venue off the host's plan; its answer says left_alone when the venue now has no login at all
                  and no account of its own (host leaves L1): HQ shows one line saying so. A game on there now: the Worker
                  answers 409 running (taking it off would freeze the host's console), HQ shows those words and asks
                  "Take off anyway", which sends it again with running_ok
     Close host   (host leaves L2) no route of its own: venue-end for each of the host's venues, one after another, then
                  host-save status ended. Each step is idempotent, so a close that stops half way finishes on a second tap.
                  It reads the list fresh first and again after a stop, and stops at a venue with a game on (no "anyway")
     bill-preview what a hand bill for a period would cover (writes nothing)
     bill-record  Record a bill: the amount HQ typed from the preview; the Worker works it out again and refuses any other
                   (both with missed: true and a reason: a hand bill nobody recorded in time, at the team counts of that time)
     bill-status  a recorded bill moves to invoiced, paid or void
   HOSTS ARE BILLED THE MONTH AHEAD (Dean, 30 Nov 2026). The Worker says bill_timing 'advance'; with any other value
   this tab shows no Record button (only the advance rules are built). Recording a bill charges nothing and sends
   nothing: HQ bills the host by hand and this is the record of it.

   SWITCHED OFF, NOTHING SHOWS. The tab stays hidden unless /admin/host-plan/list answers ok: while VPH_HOST_PLAN is off
   the Worker answers 404, and an HQ role it refuses answers 401/403. Nothing here holds player data.
   House rules: no em dashes; lowercase venueplay; trivia before musical bingo; every value escaped.
   ========================================================================== */
(function (root) {
  "use strict";
  var doc = root.document;
  var API = root.VP_HOSTS_API || "https://api.venueplay.com.au";
  var S = { data: null, loading: false, msg: {}, preview: {}, note: null, closing: {}, sform: {} };
  var GAMES = [["trivia", "Trivia"], ["musical", "Musical bingo"]];   // trivia first, always
  var STATUS = { pending: "Setting up", active: "Live", paused: "Paused", ended: "Closed" };
  var UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function $(id) { return doc.getElementById(id); }
  function teams(n) { n = n || 0; return n + (n === 1 ? " team" : " teams"); }
  function money(c) { return "$" + ((c || 0) / 100).toFixed(2); }
  /* THE NAME THE TV WILL SHOW (review-host-name-on-tv-30nov S4): the SAME cleaning as the billing Worker's vphSeedName
     (venueplay-api-FULL.js), shown on the host's card before Link, so the person linking SEES what goes on a pub TV.
     Hidden characters out, em dash to " - ", no control characters or < >, spaces squeezed, at most 32 cut back to the
     last space, never half an emoji; C1 controls, soft hyphen and Hangul fillers out too; after a cut no dangling
     " -", "," or "&" and never half a flag. host-plan-next section 10 runs this and the Worker's on the same 30 names. */
  var TV_NAME_MAX = 32;
  function hqTvName(v) {
    var f = String(v == null ? "" : v).replace(/[\u0080-\u009f\u00ad\u034f\u115f\u1160\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\u3164\ufeff\uffa0]/g, "").replace(/\s*\u2014\s*/g, " - ")
      .replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim();
    var s = f;
    if (f.length > TV_NAME_MAX) {
      s = f.slice(0, TV_NAME_MAX);
      var sp = s.lastIndexOf(" ");
      if (f.charAt(TV_NAME_MAX) !== " " && sp >= 8) s = s.slice(0, sp);
    }
    s = s.replace(/[\ud800-\udbff]$/, "").replace(/^[\udc00-\udfff]/, "");
    if (f.length > TV_NAME_MAX) {
      s = s.replace(/[\s,&\u2013\u2014-]+$/, "");
      var ri = s.match(/(?:\ud83c[\udde6-\uddff])+$/);
      if (ri && (ri[0].length / 2) % 2 === 1) s = s.slice(0, -2).replace(/[\s,&\u2013\u2014-]+$/, "");
    }
    return s.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, TV_NAME_MAX);
  }
  /* What Link / Give access did about the Hosted by card (the Worker's brand answer), in plain words. */
  var BRAND_WORDS = {
    made: "Hosted by card made.",
    had: "Hosted by card: they already had one, left as it is.",
    no_name: "Hosted by card: no name to show, so none made.",
    no_login: "Hosted by card: no login yet. Tap Give access once they have signed in.",
    failed: "Hosted by card: could not make the card. Tap Give access to try again."
  };
  /* HOST LEAVES (builds/DESK-PREP-1DEC.md B1), words for Dean's yes. L1: a venue left with no login and no account. */
  var LEFT_ALONE_WORDS = "{venue} has no host and no venueplay account now. Offer it its own account, or close it.";
  function leftAloneWords(name) { return LEFT_ALONE_WORDS.replace("{venue}", name || "This venue"); }
  /* L2: Close host. */
  function closeAsk(name, n) {
    return "Close " + name + "? " + (n ? (n === 1 ? "Their 1 venue is" : "Their " + n + " venues are") + " taken off the plan and their access there goes. " : "")
      + "Hand billing goes off. Bills already recorded stay. Nothing is charged. " + (n ? "Each pub is told it can carry on with venueplay itself, and HQ gets a ticket for each." : "Nothing is sent.");
  }
  /* THE PUB'S CARRY-ON PATH (piece 2, 11 Dec 2026): venue-end's carry_on says how the pub was told. One line, red when
     nothing reached the pub (HQ must follow the ticket up by phone). Unknown values say nothing. */
  var CARRY_WORDS = {
    email: "{venue} was emailed that it can carry on with its own venueplay account.",
    email_failed: "The email to {venue} did not go, so call them.",
    no_contact: "{venue} is Don't contact, so nothing was sent.",
    no_email: "We hold no email for {venue}, so nothing was sent: call them.",
    unsubscribed: "{venue}'s email address has unsubscribed, so nothing was sent: call them.",
    hq_not_told: "{venue} was not told (you chose not to).",
    failed: "{venue} could not be told just now. Tell them by hand."
  };
  var CARRY_BAD = { email_failed: true, no_contact: true, no_email: true, unsubscribed: true, failed: true };   // and any answer with no ticket
  var CARRY_NO_TICKET_OK = { hq_not_told: true, failed: true };
  function carryBad(j) { var c = j && j.carry_on; return !!(c && CARRY_WORDS[c.told] && (CARRY_BAD[c.told] || (!c.ticket_no && !CARRY_NO_TICKET_OK[c.told]))); }
  function carryWords(j) {
    var c = j && j.carry_on, w = c && CARRY_WORDS[c.told];
    if (!w) return "";
    return " " + w.replace("{venue}", c.venue || "The pub") + (c.ticket_no ? " Ticket #" + c.ticket_no + "." : CARRY_NO_TICKET_OK[c.told] ? "" : " No ticket was made: note it by hand.");
  }
  /* A game on at the venue (the Worker's 409 running words, review-host-leaves-1dec MUST 1): the one End asks with them
     and a "Take off anyway" button; Close host stops there and says to tap again after that game. */
  var RUNNING_ASK = { yes: "Take off anyway", no: "Wait" };
  function runningAsk(words) { return words + " Take it off anyway?"; }
  var CLOSE_AFTER_GAME = " Nothing after that was changed. Tap Close host again when that game has finished.";
  function brandWords(b) { return BRAND_WORDS[b] ? " " + BRAND_WORDS[b] : ""; }
  function gamesText(g) { return GAMES.filter(function (x) { return (g || []).indexOf(x[0]) >= 0; }).map(function (x) { return x[1]; }).join(", ") || "None"; }

  /* ---- what each button sends: one place, so the test reads the same bodies the page sends ---- */
  var ACT = {
    plan:   function (id, on) { return ["/admin/host-plan/manual-billing", { host_id: id, on: on === true }]; },
    status: function (id, st) { return ["/admin/host-plan/host-save", { id: id, status: st }]; },
    link:   function (hostId, venueId, games, teamCount) { return ["/admin/host-plan/venue-link", { host_id: hostId, venue_id: venueId, games: games, team_count: teamCount }]; },
    access: function (linkId) { return ["/admin/host-plan/venue-access", { link_id: linkId }]; },
    end:    function (linkId, reason) { return ["/admin/host-plan/venue-end", { link_id: linkId, reason: reason || "" }]; },
    /* A hand bill missed at the time, recorded late with a reason (audit A11-S2, 28 Dec 2026). */
    missedPreview: function (hostId, ps, pe) { return ["/admin/host-plan/bill-preview", { host_id: hostId, period_start: ps, period_end: pe, missed: true }]; },
    missedRecord: function (hostId, ps, pe, amountCents, ref, reason) { return ["/admin/host-plan/bill-record", { host_id: hostId, period_start: ps, period_end: pe, amount_cents: amountCents, reference: ref || "", missed: true, reason: reason }]; },
    preview: function (hostId, ps, pe) { return ["/admin/host-plan/bill-preview", { host_id: hostId, period_start: ps, period_end: pe }]; },
    record: function (hostId, ps, pe, amountCents, ref) { return ["/admin/host-plan/bill-record", { host_id: hostId, period_start: ps, period_end: pe, amount_cents: amountCents, reference: ref || "" }]; },
    hostAdd: function (contact, trading, mobile, email) { return ["/admin/host-plan/host-add", { contact_name: contact, trading_name: trading, mobile: mobile, email: email || "" }]; },
    shell:  function (hostId, f, games, teamCount, reqId) { return ["/admin/host-plan/venue-shell", { host_id: hostId, name: f.name, suburb: f.suburb, state: f.state, postcode: f.postcode,
      kind: f.kind, real: f.real === "real" ? true : f.real === "test" ? false : null, games: games, team_count: teamCount, request_id: reqId }]; },
    cardReopen: function (hostId, ps) { return ["/admin/host-plan/card-reopen", { host_id: hostId, period_start: ps }]; },
    cardStart: function (hostId, ps) { return ["/admin/host-plan/card-start", { host_id: hostId, period_start: ps }]; },
    bstatus: function (billId, st, reason) { return ["/admin/host-plan/bill-status", st === "void" ? { bill_id: billId, status: st, reason: reason || "" } : { bill_id: billId, status: st }]; }
  };
  /* ONE ID PER FILLED SHELL FORM: kept while the form says the same thing, so a retry after a dropped answer is the same
     request and the Worker never makes a second venue. A fresh one after a success, and a fresh one when any box changes
     (review S5: it was one per host card). (Add host needs none: the Worker answers the same mobile and business again
     as the same host.) */
  var REQ = {}, BUSY = {};
  function reqId(k, fp) {
    fp = fp == null ? "" : String(fp);
    if (REQ[k] && REQ[k].fp === fp) return REQ[k].id;
    var b = [], c = root.crypto;
    for (var i = 0; i < 16; i++) b.push(0);
    if (c && c.getRandomValues) { var u = new Uint8Array(16); c.getRandomValues(u); for (var j = 0; j < 16; j++) b[j] = u[j]; }
    else { var t = Date.now() + (++reqSeq) * 7919; for (var k2 = 0; k2 < 16; k2++) { b[k2] = (t >>> ((k2 % 4) * 8)) & 255 ^ (k2 * 37 + reqSeq) & 255; } }
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = b.map(function (x) { return (x + 256).toString(16).slice(1); }).join("");
    REQ[k] = { fp: fp, id: h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20) };
    return REQ[k].id;
  }
  var reqSeq = 0;
  var STATES = ["QLD", "NSW", "ACT", "VIC", "TAS", "SA", "WA", "NT"];
  /* The shell form's own check before anything is asked or sent (the Worker checks all of it again). */
  function shellFrom(f, games, n) {
    if (!f.name) return "Type the pub's name.";
    if (!f.suburb) return "Type the suburb the pub is in.";
    if (STATES.indexOf(f.state) < 0) return "Pick the pub's state.";
    if (!/^\d{4}$/.test(f.postcode)) return "Type the pub's 4-digit postcode.";
    if (f.kind !== "pub" && f.kind !== "club") return "Choose pub or club.";
    if (f.real !== "real" && f.real !== "test") return "Choose real or test.";
    if (!games.length) return "Pick trivia, musical bingo or both.";
    if (!(n >= 1 && n <= 500)) return "Teams must be a whole number from 1 to 500.";
    return "";
  }
  function shellAsk(hostName, f) {
    return f.real === "real"
      ? "Make " + f.name + ", " + f.suburb + " " + f.state + " as a REAL pub billed by " + hostName + ", and put it on their plan? It counts as a customer venue. Nothing is sent to anyone."
      : "Make " + f.name + ", " + f.suburb + " " + f.state + " as a TEST pub (ours, left out of every count) billed by " + hostName + ", and put it on their plan?";
  }
  /* A name that differs only by the kind of place (Royal Hotel, Royal Tavern) at one postcode: HQ says whether it is a
     different pub before it is made. */
  /* The same name on an old row with NO postcode (fix 2, re-review S-B): maybe another pub anywhere, so asked. */
  function unsureAsk(j) {
    return "This may be the same pub as " + (j.looks_like || "a pub on venueplay") + " (venue id " + (j.venue_id || "?") + (j.slug ? ", TV address " + j.slug : "") + "). Is it a different pub?" + payerWords(j.existing);
  }
  var UNSURE_BUTTONS = { yes: "Yes, make a new one", no: "No" };
  function looksAsk(name, other, existing, alikes) {
    if (alikes && alikes.length > 1) return looksAskAll(name, alikes);
    return name + " looks like " + other + ", already on venueplay. Is " + name + " a different pub? Make it as a new pub?" + payerWords(existing);
  }
  /* SEVERAL look-alikes (fix 5, re-review 4 SHOULD-2): one yes makes the pub beside EVERY one of them, so every one is
     listed, closest first (the Worker's order), each with its id, TV address, postcode and who pays; the first 10 (5 until
     fix 6: a true twin came 7th and was hidden), then "and N more". Shown as plain text (vpAsk sets textContent); each
     name is put on one line so a name can never add lines of its own to the ask. Never a link suggestion.
     Fix 6: each line is the name, postcode ("no postcode on file" when there is none: it may be anywhere, re-review 5
     NOTE-1), TV address (one per venue) and who pays. The venue ids stay in the red words a No leaves on the form: with
     a 36-letter id on each of 10 lines the ask ran past a phone screen and opened scrolled to OK, the question and the
     closest look-alike out of sight. */
  var ASK_SHOWN = 10;
  function oneLine(v) { return String(v == null ? "" : v).replace(/[\s\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim().slice(0, 120); }
  function payerLine(e) {
    var st = e && e.status;
    if (st === "paying") return "PAYING venue (" + (e.paid_by === "group" ? "in a group" : "own account") + ")";
    if (st === "closed") return "CLOSED venue";
    if (st === "host-billed") return "billed to a host plan";
    if (st === "free") return "not paying yet";
    return "who pays could not be read";
  }
  looksAsk.all = looksAskAll;   // for the suite (T.looksAsk.all), kept off the export line
  function looksAskAll(name, alikes) {
    var n = oneLine(name), lines = alikes.slice(0, ASK_SHOWN).map(function (e, i) {
      var at = [e.postcode ? oneLine(e.postcode) : "no postcode on file", e.tv_address ? "TV address " + oneLine(e.tv_address) : ""].filter(Boolean).join(", ");
      return (i + 1) + ". " + oneLine(e.name) + " (" + at + "): " + payerLine(e) + ".";
    });
    if (alikes.length > ASK_SHOWN) lines.push("and " + (alikes.length - ASK_SHOWN) + " more.");
    var paid = alikes.some(function (e) { return !e || (e.status !== "free" && e.status !== "closed"); });
    return n + " looks like " + alikes.length + " pubs already on venueplay. Is " + n + " a different pub from ALL of them? Make it as a new pub?"
      + "\n\n" + lines.join("\n")
      + "\n\nA yes makes " + n + " as a new pub beside every one of them." + (paid ? " If any one of them is this pub, say No: a host plan pub made next to a paying or billed venue would be billed twice." : " If any one of them is this pub, say No.");
  }
  /* Who pays for the pub already there (fix 3, re-review SHOULD-1), so a yes is never a blind one: a pub made next to a
     paying venue that is really the same pub is billed twice. Never suggests linking it. */
  function payerWords(e) {
    var st = e && e.status;
    if (st === "paying") return " It is already a PAYING venue (" + (e.paid_by === "group" ? "in a group" : "own account") + "). A host plan pub made next to it would be billed twice. Only say yes if this is a different pub.";
    if (st === "closed") return " It is a CLOSED venue.";
    if (st === "host-billed") return " It is already billed to a host plan. A pub made next to it would be billed twice. Only say yes if this is a different pub.";
    if (st === "free") return "";
    return " Who pays for it could not be read. Only say yes if this is a different pub.";
  }
  function shellDone(j) {
    var sh = j.shell || {};
    return (j.already ? "Already made: " : "Made ") + (sh.name || "the pub") + " (" + (sh.suburb || "") + ", TV address " + (sh.slug || "") + ") and put it on the plan." + brandWords(j.brand)
      + (j.held_words ? " " + j.held_words : "");
  }
  /* The same record, with HQ's yes to a catch-up line at today's count (round 4 review, F1). */
  function withRunningOk(a) { var b = {}; for (var k in a[1]) b[k] = a[1][k]; b.running_ok = true; return [a[0], b]; }
  function withCountOk(a) { var b = {}; for (var k in a[1]) b[k] = a[1][k]; b.today_count_ok = true; return [a[0], b]; }
  /* "$30", "30.5", "30.50" -> cents; anything else (more than 2 decimals, a minus, words) -> null. */
  function cents(v) {
    var t = String(v == null ? "" : v).replace(/[$,\s]/g, "");
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null;
    var p = t.split("."); return parseInt(p[0], 10) * 100 + (p[1] ? parseInt((p[1] + "0").slice(0, 2), 10) : 0);
  }
  /* Record a bill from what HQ typed: the ACT, or the words to show. */
  function recordFrom(hostId, ps, pe, dollars, ref) {
    var c = cents(dollars);
    if (c == null) return { error: "Type the amount from the preview, in dollars (like 50.65)." };
    if (!ps || !pe) return { error: "Pick the period first, then Preview a bill." };
    return { act: ACT.record(hostId, ps, pe, c, String(ref || "").trim()) };
  }
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function monthName(d) { d = String(d || ""); return MONTHS[+d.slice(5, 7) - 1] + " " + d.slice(0, 4); }
  function brisToday(now) { return new Date((now == null ? Date.now() : now) + 10 * 36e5).toISOString().slice(0, 10); }
  /* Voiding the bill of a month that has STARTED (Brisbane day) loses that month for good: only next month can be
     billed (review 30 Nov round 2, N2). Say so, with the month and the money, before the reason is asked. */
  /* A PAID bill gets other words (round 3, S-c): the money was already taken, voiding it does not give it back (there is
     no refund path in venueplay), and for a month not started yet, recording it again is a second bill for that month. */
  function voidWarning(b, now) {
    if (!b || !b.period_start) return "";
    var started = brisToday(now) >= b.period_start, m = monthName(b.period_start);
    if (b.status === "paid") return "This bill is already paid. Voiding it does not refund the " + money(b.amount_cents) + " (nothing here can refund it). "
      + (started ? m + " cannot be billed again after this." : "If " + m + " is recorded again, that is a second bill for the same month.") + " Continue?";
    if (!started) return "";
    return "Voiding this bill means " + m + " cannot be billed again. " + money(b.amount_cents) + " will not be charged. Continue?";
  }
  function findBill(id) {
    var hs = (S.data && S.data.hosts) || [];
    for (var i = 0; i < hs.length; i++) for (var j = 0; j < (hs[i].bills || []).length; j++) if (hs[i].bills[j].id === id) return hs[i].bills[j];
    return null;
  }
  var NEXT = { recorded: ["invoiced", "paid", "void"], invoiced: ["paid", "void"], paid: ["void"], void: [] };
  var NEXT_WORD = { invoiced: "Invoiced", paid: "Paid", void: "Void" };
  function billRow(b, nextPs) {
    return '<div class="rowbetween" data-vph-bill="' + esc(b.id) + '" style="margin:4px 0 0"><span class="note" style="margin:0">'
      + esc(b.period_start) + " to " + esc(b.period_end) + " · " + esc(money(b.amount_cents)) + " · " + esc(b.status) + (b.reference ? " · " + esc(b.reference) : "")
      + (b.method === "card" ? " · charged to the host's card" : "")
      + (b.status === "void" ? " · " + (b.void_reason ? "voided: " + esc(b.void_reason) : "no reason found") : "") + "</span>"
      + '<span class="sp"></span>'
      /* A card bill (migration 263): Stripe marks it paid; HQ may only void it, and the Worker says when it cannot yet. */
      + ((b.method === "card" ? (b.status === "recorded" || b.status === "invoiced" ? ["void"] : []) : (NEXT[b.status] || []))).map(function (st) { return '<button class="btn ghost" data-vph-act="bstatus" data-bill="' + esc(b.id) + '" data-to="' + st + '">' + NEXT_WORD[st] + "</button>"; }).join(" ")
      /* Any void bill (hand or card) holds its month for the card (round 3, R3-S1); method is sent only with the card switch set. */
      + (b.method && b.status === "void" && nextPs && b.period_start === nextPs ? ' <button class="btn ghost" data-vph-act="cardreopen" data-host="' + esc(b.host_id) + '" data-month="' + esc(b.period_start) + '">Charge the card again</button>' : "")
      + "</div>";
  }
  /* A catch-up line that had to use today's team count (the count at link was not found): one line per venue, red
     (review 30 Nov round 3, R1). */
  function countWarn(j) { return ((j && j.count_warnings) || []).map(function (w) { return " " + w.words; }).join(""); }
  /* The question HQ must say yes to before a bill with such a line is recorded (the Worker refuses it otherwise). */
  function countAsk(ws) {
    var n = (ws || []).map(function (w) { return w.name || "a venue"; });
    return "Count at link was not found for " + (n.length < 2 ? n.join("") : n.slice(0, -1).join(", ") + " and " + n[n.length - 1]) + ": today's count will be used. Record anyway?";
  }
  /* Which days a catch-up line covers, by name, so HQ can write the invoice from it (review 30 Nov round 3, S-a: a line
     can be up to two months back). "10 to 31 December 2026", "31 December 2026", "all of January 2027". */
  function lineWhen(x) {
    var d1 = +String(x.from || "").slice(8, 10), last = d1 + (x.days || 0) - 1, m = monthName(x.from);
    return x.days === x.of_days ? "all of " + m : x.days === 1 ? d1 + " " + m : d1 + " to " + last + " " + m;
  }
  var RECORD_OFF_WORDS = "Hand billing is off for this host, so no bill can be recorded. Turn it on first.";   // one copy: the preview and the Record box say the same
  /* Host plan busy nights (main 1179 (e)): the extra players the Worker put on this host's account, ONE line per venue and
     month of nights (review M1, 7 Dec), each on one bill only. Lines that did not fit on this bill go on the next one, and
     the preview says so. Nothing is said when there are none, so the preview reads as before. */
  function busyWords(j) {
    var busy = j.busy_nights || [], left = j.busy_carried, out = "";
    if (busy.length) {
      var one = busy.every(function (x) { return x.rate_cents != null && x.rate_cents === busy[0].rate_cents; });   // one rate: say it once; else each line's sum stands
      out = " Busy nights, extra players" + (one ? " at " + money(busy[0].rate_cents) + " each" : "") + ": " + busy.map(function (x) {
        var m = /^\d{4}-\d{2}$/.test(String(x.month || "")) ? " (" + monthName(x.month + "-01") + ")" : "";
        return x.name + m + (x.nights > 0 ? ", " + x.nights + (x.nights === 1 ? " night" : " nights") : "") + ", " + x.players_over + (x.players_over === 1 ? " extra player" : " extra players") + ", " + money(x.amount_cents);
      }).join("; ") + ".";
    }
    if (left && left.lines > 0) out += " " + left.lines + (left.lines === 1 ? " more busy-night line (" : " more busy-night lines (") + money(left.amount_cents) + ") did not fit on this bill and go on the next one.";
    return out;
  }
  function previewWords(j) {
    var part = j.part_month || [];
    return "Month ahead: " + teams(j.teams) + " across " + (j.venues || []).length + ((j.venues || []).length === 1 ? " venue" : " venues") + ", " + money(j.month_cents) + " at " + money(j.rate_cents) + " a team."
      + (part.length ? " Catch-up for days no bill has charged yet: " + part.map(function (x) { return x.name + " " + lineWhen(x) + ", " + teams(x.team_count) + ", " + x.days + " of " + x.of_days + " days, " + money(x.amount_cents); }).join("; ") + "." : "")
      + (j.missed && j.missed.words ? " " + j.missed.words : "")
      + busyWords(j)
      + countWarn(j)
      /* The bill's own period and the host's bill day, from the Worker (13 Dec 2026: the day the plan started, after the
         free first month; never a fixed day). A month line worked out by the day says its days. */
      + (j.folded && j.folded.words ? " " + j.folded.words : "")   // a short bill under the card minimum, folded in (review 13 Dec S3)
      + (j.period_words ? " This bill is for " + j.period_words + (j.bill_day_words ? "; the bill day is " + j.bill_day_words : "") + "." : "")
      + ((j.venues || []).some(function (v) { return v.days; }) ? " By the day: " + (j.venues || []).filter(function (v) { return v.days; }).map(function (v) { return v.name + " " + v.days + " of " + v.of_days + " days, " + money(v.amount_cents); }).join("; ") + "." : "")
      + " Total " + money(j.total_cents) + "."
      /* With hand billing off there is no Record a bill box, so the preview never says "type" it (review 30 Nov S1). */
      + (j.plan_on === true ? " To record it, type " + money(j.total_cents) + "." : " " + RECORD_OFF_WORDS);
  }

  /* Real or test, and held for section 6 (review S6), in the badge style the host card already uses. */
  function venueTags(v) {
    return (v.test === true ? ' <span class="badge" data-vph-vtest="test">Test</span>' : v.test === false ? ' <span class="badge" data-vph-vtest="real">Real</span>' : "")
      + (v.held ? ' <span class="badge" data-vph-vheld style="color:#FF6B6B;border-color:rgba(255,107,107,.45)">Games wait for Terms section 6</span>' : "");
  }
  function venueRow(h, v) {
    return '<tr data-vph-link="' + esc(v.link_id) + '"><td><b>' + esc(v.name) + "</b>" + venueTags(v) + "</td><td>" + esc(gamesText(v.games)) + "</td>"
      + "<td>" + esc(teams(v.team_count)) + (v.pending_team_count ? '<div class="note" style="margin:2px 0 0">going down to ' + esc(teams(v.pending_team_count)) + " from the next bill</div>" : "") + "</td>"
      + '<td><button class="btn ghost" data-vph-act="access" data-link="' + esc(v.link_id) + '">Give access</button> '
      + '<button class="btn ghost" data-vph-act="end" data-link="' + esc(v.link_id) + '" data-name="' + esc(v.name) + '">Take off the plan</button>'
      + ' <button class="btn ghost" data-vph-act="endquiet" data-link="' + esc(v.link_id) + '" data-name="' + esc(v.name) + '">Take off, don\'t tell the pub</button></td></tr>';
  }
  /* THE HAND-BILLING SWITCH (INBOX 991): its own button, posting to /admin/host-plan/manual-billing. A paused host has
     none (the Worker leaves a paused host's hand billing as it is), and says so. */
  function billingSwitchHtml(h) {
    if (h.status === "paused") return '<span class="note" style="margin:0" data-vph-planheld>Paused: hand billing is left as it is.</span> ';
    /* A host still setting up cannot have hand billing turned on (the Worker refuses: the lock and the account line count
       only a Live host). Make them Live first. One found with it on can still be turned off. */
    if (h.status === "pending" && !h.plan_on) return '<span class="note" style="margin:0" data-vph-planpending>Setting up: make them Live first, then hand billing can go on.</span> ';
    return '<button class="btn ghost" data-vph-act="plan" data-host="' + esc(h.id) + '" data-on="' + (h.plan_on ? "0" : "1") + '" data-name="' + esc(h.trading_name) + '">'
      + (h.plan_on ? "Turn hand billing off" : "Turn hand billing on") + "</button> ";
  }
  /* The badge. A Live host: on or off. A host moved back to Setting up with hand billing still on: greyed, saying the
     host is not Live, because nothing can be previewed or recorded for them (the Worker refuses a pending host). */
  function planBadge(h) {
    if (!h.plan_on) return ' <span class="badge" data-vph-plan="off">Hand billing off</span>';
    if (h.status === "pending") return ' <span class="badge" data-vph-plan="notlive" style="opacity:.55">Hand billing on (host not Live)</span>';
    return ' <span class="badge vphb-on" data-vph-plan="on">Hand billing on</span>';
  }
  function billingAsk(name, on) {
    return on ? "Turn hand billing on for " + name + "? HQ then bills them by hand each month and records the bills here. Nothing is charged or sent."
      : "Turn hand billing off for " + name + "? No bill can be recorded for them until it is on again. Bills already recorded stay. Nothing is charged or sent.";
  }
  /* THE HOST'S TEAM (piece 3, migration 262): who else runs nights for this host, read only here (the owner changes it on
     their host page). No team key (before 262, or a read that failed): nothing shown. */
  function teamHtml(h) {
    if (!Array.isArray(h.team) || !h.team.length) return "";
    return '<div class="note" data-vph-team style="margin:2px 0 0">Team: ' + h.team.map(function (m) {
      var n = (m.venue_ids || []).length;
      return "<b>" + esc(m.name || "Team host") + "</b>" + (m.mobile ? " " + esc(m.mobile) : "") + " (" + n + (n === 1 ? " venue" : " venues")
        + (m.can_see_bills ? ", sees bills" : "") + (m.can_remove_venues ? ", can take venues off" : "") + ")";
    }).join(", ") + "</div>";
  }
  function tvNameHtml(h) {
    var n = hqTvName(h.trading_name);
    return '<div class="note" data-vph-tvname style="margin:2px 0 0">' + (n
      ? "Shown on the TV as: <b>" + esc(n) + "</b> (unless they have set their own)"
      : "Shown on the TV as: nothing (no usable name)") + "</div>";
  }
  /* THE HOST'S OWN TERMS RECORD (row 656 slice, 3 Dec 2026): the list's terms_accepted, earliest row. Absent = the read
     failed (never shown as "not on record"); null = no record yet. HQ only: the host's page is not told.
     The day is the BRISBANE day (brisToday, the same clock as the bills; new-04 S1, 4 Dec): the record is a UTC time, so a
     sign-up at 09:30 Brisbane is 23:30 UTC the day before and the UTC day would be wrong. The words in brackets say WHERE
     the Terms line was shown (new-04 S2): detail.where, not detail.source, because a self sign-up can be recorded on the
     host page. An unknown place gets plain neutral words, never a code. */
  var TERMS_WHERE = { signup_page: " (at sign-up)", host_page: " (on their host page)" };
  function termsLine(h) {
    if (!h || !("terms_accepted" in h)) return '<div class="note" data-vph-terms="unknown" style="margin:2px 0 0">Terms: could not check just now</div>';
    var t = h.terms_accepted;
    if (!t) return '<div class="note" data-vph-terms="none" style="margin:2px 0 0">Terms: not on record yet (recorded when they sign up, or first open their host page)</div>';
    var ms = Date.parse(String(t.at || "").replace(" ", "T").replace(/(\.\d{3})\d+/, "$1").replace(/([+-]\d\d)$/, "$1:00")), d = isNaN(ms) ? "" : brisToday(ms);
    var where = t.source === "hq_added" && (t.where === "host_page" || !t.where) ? " (added by HQ, on their host page)"
      : TERMS_WHERE.hasOwnProperty(t.where) ? TERMS_WHERE[t.where] : " (where not recorded)";
    return '<div class="note" data-vph-terms="yes" style="margin:2px 0 0">Terms accepted ' + esc(/^\d{4}-\d\d-\d\d$/.test(d) ? (+d.slice(8, 10)) + " " + MONTHS[+d.slice(5, 7) - 1] + " " + d.slice(0, 4) : "(no date)")
      + where + "</div>";
  }
  /* THE HOST'S CARD (migration 263, 11 Dec 2026): only when the list sends card_billing, which the Worker does only while
     VPH_HOST_CARD is set (unset, this adds nothing). The card is the host's own; HQ sees the brand, last four and expiry. */
  function cardLine(h) {
    if (!h || !h.card_billing) return "";
    var cb = h.card_billing, c = cb.card;
    var say = c ? "Card: " + esc(c.brand || "card") + " ending " + esc(c.last4) + (c.exp ? ", expires " + esc(c.exp) : "") + " (added by the host)" : "Card: none yet (the host adds it on their host page)";
    /* The first card charge waits for HQ's yes that no bill for that month was sent by hand (review 12 Dec, S-5). */
    var start = cb.started_from ? " · card billing from " + esc(dayWords(cb.started_from) || monthName(cb.started_from))
      : (c ? ' <button class="btn ghost" data-vph-act="cardstart" data-host="' + esc(h.id) + '" data-name="' + esc(h.trading_name) + '">Start card billing</button>' : "");
    var missed = (cb.missed || []).map(function (m) { return '<div class="note" data-vph-card-missed style="margin:2px 0 0;color:#FF6B6B">Not charged by card: the bill from ' + esc(dayWords(m) || m) + " (no bill was made in time; record it by hand if it is owed)</div>"; }).join("");
    /* A dispute on a host's card charge (Dean, 13 Dec 2026): HQ deals with it in Stripe; the host is NOT paused for it. */
    missed += (cb.disputes || []).map(function (d) { return '<div class="note" data-vph-card-dispute="' + (d.closed ? "closed" : "open") + '" style="margin:2px 0 0' + (d.closed ? "" : ";color:#FF6B6B") + '">'
      + (d.closed ? "Card dispute closed (" + esc(d.status || "closed") + "): " : "Card payment disputed: ") + esc(d.amount || "") + (d.reason ? ", " + esc(d.reason) : "")
      + (!d.closed && d.respond_by ? ", respond in Stripe by " + esc(d.respond_by) : "") + (d.closed ? "" : ". The host is not paused.") + "</div>"; }).join("");
    return '<div class="note" data-vph-card="' + (c ? "yes" : "none") + '" style="margin:2px 0 0">' + say + start
      + (cb.paused_for_payment ? ' <b style="color:#FF6B6B">Paused: a card payment did not go through</b>' : "") + "</div>" + missed;
  }
  /* THE HOST'S NEXT BILL (13 Dec 2026): the Worker's billing.next, from the host's own bill day after the free first month
     (vphNextBill). Never worked out here: no billing on the list (a read that failed) is no button and no date. */
  function hostById(id) { var hs = (S.data && S.data.hosts) || []; for (var i = 0; i < hs.length; i++) if (hs[i].id === id) return hs[i]; return null; }
  function nextStart(h) { return (h && h.billing && h.billing.next && h.billing.next.period_start) || null; }
  function nextWords(h, ps) { var n = h && h.billing && h.billing.next; return n && n.period_start === ps && n.words ? n.words : ps ? monthName(ps) : "the next bill"; }
  function billingWords(h) { return h && h.billing && !h.billing.plan_start ? h.billing.words || "" : ""; }
  function dayWords(d) { d = String(d || ""); return /^\d{4}-\d\d-\d\d$/.test(d) ? (+d.slice(8, 10)) + " " + MONTHS[+d.slice(5, 7) - 1] + " " + d.slice(0, 4) : ""; }
  function dayBefore(d) { var t = Date.parse(String(d || "") + "T00:00:00Z"); return isNaN(t) ? "" : new Date(t - 864e5).toISOString().slice(0, 10); }
  /* One line: when the plan started, the free month, the bill day and the next bill, all the Worker's. */
  function billingLine(h) {
    var b = h && h.billing;
    if (!b) return "";
    if (b.not_started) return '<div class="note" data-vph-billing="off" style="margin:2px 0 0">' + esc(b.words || "") + "</div>";
    if (!b.plan_start) return '<div class="note" data-vph-billing="none" style="margin:2px 0 0;color:#FF6B6B">' + esc(b.words || "The day this host plan started is not on record.") + "</div>";
    var n = b.next || {};
    return '<div class="note" data-vph-billing="yes" style="margin:2px 0 0">Host plan started ' + esc(dayWords(b.plan_start)) + " · first month free to the end of " + esc(dayWords(dayBefore(b.free_until)))
      + " · billed on " + esc(b.bill_day_words || "") + (n.words ? " · next bill " + esc(n.words) + (n.billable ? "" : " (can be made from " + esc(dayWords(n.from)) + ")") : "") + "</div>";
  }
  /* The hand bills nobody recorded in time (the Worker's list): each with its own button while the host can be billed. */
  function missedLine(h, timing) {
    var can = timing === "advance" && h.plan_on === true && h.status === "active";
    return (h.missed_bills || []).map(function (m) {
      return '<div class="note" data-vph-missed="' + esc(m.period_start) + '" style="margin:6px 0 0;color:#FF6B6B">No bill was recorded for ' + esc(m.words) + "."
        + (can ? ' <button class="btn ghost" data-vph-act="recordmissed" data-host="' + esc(h.id) + '" data-ps="' + esc(m.period_start) + '" data-pe="' + esc(m.period_end) + '" data-words="' + esc(m.words) + '">Record missed bill</button>' : "") + "</div>";
    }).join("");
  }
  /* What a missed bill comes to, line by line, asked before anything is recorded. */
  function missedAsk(j, words) {
    return "Record the missed bill for " + words + ": " + money(j.total_cents) + "? "
      + (j.venues || []).concat(j.part_month || []).map(function (v) { return v.name + " " + teams(v.team_count) + (v.days ? ", " + v.days + " of " + v.of_days + " days" : "") + ", " + money(v.amount_cents); }).join("; ")
      + ". These are the team counts from that time, not today's. Nothing is charged or sent: you still send them the bill." + countWarn(j);
  }
  function cardStartAsk(name, words) {
    return "Start card billing for " + name + " from " + words + "?\n\nOnly say yes if NO bill for " + words + " has been sent to them by hand (a Stripe invoice or a payment link). If one has, record it here first, or that month is charged twice.";
  }
  function hostHtml(h, timing) {
    var id = esc(h.id), m = S.msg[h.id];
    var venues = h.venues || [];
    return '<div class="panel pad" data-vph-host="' + id + '" style="margin-bottom:14px">'
      + '<div class="rowbetween"><div><b style="font-size:16px">' + esc(h.trading_name) + "</b>"
      + ' <span class="badge" data-vph-status>' + esc(STATUS[h.status] || h.status) + "</span>"
      + planBadge(h)
      + tvNameHtml(h) + teamHtml(h)
      + '<div class="note" style="margin:2px 0 0">' + esc(h.contact_name || "") + (h.src ? " · from " + esc(h.src) : "") + " · " + esc(teams(h.total_teams)) + " across " + venues.length + (venues.length === 1 ? " venue" : " venues") + "</div>" + termsLine(h) + billingLine(h) + cardLine(h) + "</div>"
      + '<span class="sp"></span>'
      + billingSwitchHtml(h)
      + '<button class="btn ghost" data-vph-act="close" data-host="' + id + '" data-name="' + esc(h.trading_name) + '"' + (S.closing[h.id] ? " disabled" : "") + '>Close host</button> '
      + '<select data-vph-act="status" data-host="' + id + '" aria-label="Status">'
      + ["pending", "active", "paused"].map(function (s) { return '<option value="' + s + '"' + (h.status === s ? " selected" : "") + ">" + STATUS[s] + "</option>"; }).join("")
      + "</select></div>"
      + (venues.length
        ? '<div class="tscroll" style="margin-top:10px"><table class="vphtable"><thead><tr><th>Venue</th><th>Games</th><th>Teams</th><th></th></tr></thead><tbody>'
          + venues.map(function (v) { return venueRow(h, v); }).join("") + "</tbody></table></div>"
        : '<div class="note" style="margin:10px 0 0">No venues on this host\'s plan yet.</div>')
      + '<div class="filterbar" style="margin-top:12px"><input type="text" data-vph-venue="' + id + '" placeholder="Venue id" aria-label="Venue id" maxlength="36"> '
      + GAMES.map(function (g) { return '<label class="note" style="margin:0"><input type="checkbox" data-vph-game="' + g[0] + '" data-host="' + id + '"' + (g[0] === "trivia" ? " checked" : "") + "> " + g[1] + "</label>"; }).join(" ")
      + ' <input type="number" min="1" max="500" value="10" data-vph-teams="' + id + '" aria-label="Teams" style="width:80px"> '
      + '<button class="btn" data-vph-act="link" data-host="' + id + '">Add venue</button></div>'
      + shellHtml(h)
      /* A host still setting up gets no Preview and no Record box: the Worker refuses both for a pending host, so they
         could only ever answer red (review-host-plan-fixes S2). Make them Live first. */
      + (h.status === "pending" ? "" : '<div class="filterbar" style="margin-top:8px"><input type="date" data-vph-ps="' + id + '" aria-label="Period start"' + (nextStart(h) ? ' value="' + esc(nextStart(h)) + '"' : "") + '> <input type="date" data-vph-pe="' + id + '" aria-label="Period end"' + (nextStart(h) ? ' value="' + esc(h.billing.next.period_end) + '"' : "") + '> '
      + '<button class="btn ghost" data-vph-act="preview" data-host="' + id + '">Preview a bill</button>'
      + (timing === "advance" && h.plan_on
        ? ' <input type="text" inputmode="decimal" data-vph-amt="' + id + '" placeholder="Amount $" aria-label="Amount billed in dollars" style="width:100px">'
          + ' <input type="text" data-vph-ref="' + id + '" placeholder="Invoice no." aria-label="Invoice reference" maxlength="120" style="width:120px">'
          + ' <button class="btn" data-vph-act="record" data-host="' + id + '">Record a bill</button>'
        : (timing === "advance" && !h.plan_on)
        ? ' <span class="note" style="margin:0" data-vph-recordoff>' + RECORD_OFF_WORDS + '</span>'
        : ' <span class="note" style="margin:0" data-vph-norecord>Recording a bill waits: only billing for the month ahead is built.</span>')
      + "</div>")
      + ((h.bills || []).length ? '<div style="margin:8px 0 0"><div class="note" style="margin:0">Bills (nothing is charged or sent from here)</div>' + h.bills.map(function (b) { return billRow(b, nextStart(h)); }).join("") + "</div>" : "")
      + missedLine(h, timing)
      + '<div class="note" data-vph-msg="' + id + '" style="margin:8px 0 0' + (m && m.bad ? ";color:#FF6B6B" : "") + '">' + esc(m ? m.text : "") + "</div>"
      + "</div>";
  }
  /* ADD A PUB FOR THIS HOST: a pub that is not on venueplay yet. Real or test has no default on purpose. */
  function shellHtml(h) {
    var id = esc(h.id), sv = (S.sform && S.sform[h.id]) || null, f = (sv && sv.f) || {};
    function val(x) { return x ? ' value="' + esc(x) + '"' : ""; }
    function sel(a, b) { return a && a === b ? " selected" : ""; }
    return '<div class="vphshell" data-vph-shell="' + id + '" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line)"><div class="note" style="margin:0 0 6px"><b>Add a pub for this host</b> (one that is not on venueplay yet: it is made, billed by this host, and put on their plan)</div>'
      + '<div class="filterbar"><input type="text" data-vph-sname="' + id + '" placeholder="Pub name" aria-label="Pub name" maxlength="120"' + val(f.name) + '> '
      + '<input type="text" data-vph-ssub="' + id + '" placeholder="Suburb" aria-label="Suburb" maxlength="60"' + val(f.suburb) + '> '
      + '<select data-vph-sstate="' + id + '" aria-label="State"><option value="">State</option>' + STATES.map(function (x) { return '<option value="' + x + '"' + sel(f.state, x) + '>' + x + "</option>"; }).join("") + "</select> "
      + '<input type="text" inputmode="numeric" data-vph-spc="' + id + '" placeholder="Postcode" aria-label="Postcode" maxlength="4" style="width:96px"' + val(f.postcode) + '> '
      + '<select data-vph-skind="' + id + '" aria-label="Pub or club"><option value="">Pub or club</option><option value="pub"' + sel(f.kind, "pub") + '>Pub</option><option value="club"' + sel(f.kind, "club") + '>Club</option></select> '
      + '<select data-vph-sreal="' + id + '" aria-label="Real or test"><option value="">Real or test?</option><option value="real"' + sel(f.real, "real") + '>Real pub they run</option><option value="test"' + sel(f.real, "test") + '>Test pub (ours)</option></select></div>'
      + '<div class="filterbar" style="margin-top:8px">'
      + GAMES.map(function (g) { var on = sv ? sv.games.indexOf(g[0]) >= 0 : g[0] === "trivia"; return '<label class="note" style="margin:0"><input type="checkbox" data-vph-sgame="' + g[0] + '" data-host="' + id + '"' + (on ? " checked" : "") + "> " + g[1] + "</label>"; }).join(" ")
      + ' <input type="number" min="1" max="500" value="' + (sv && sv.n >= 1 ? esc(String(sv.n)) : "10") + '" data-vph-steams="' + id + '" aria-label="Teams at this pub" style="width:80px"> '
      + '<button class="btn" data-vph-act="shell" data-host="' + id + '" data-name="' + esc(h.trading_name) + '"' + (BUSY[h.id] ? " disabled" : "") + '>' + (BUSY[h.id] ? "Making it..." : "Make it and add it") + '</button></div></div>';
  }
  /* ADD HOST: for a person who asked to be set up. Their sign-in is their mobile; nothing is sent to them from here. */
  function addHostHtml() {
    var m = S.msg["host-add"];
    return '<div class="panel pad" data-vph-addhost style="margin-bottom:14px"><div class="note" style="margin:0 0 6px"><b>Add host</b> (someone who asked us to set them up: they sign in with this mobile; nothing is sent to them from here)</div>'
      + '<div class="filterbar"><input type="text" data-vph-hname placeholder="Their name" aria-label="Their name" maxlength="80"> '
      + '<input type="text" data-vph-hbiz placeholder="Trivia business name" aria-label="Trivia business name" maxlength="80"> '
      + '<input type="tel" data-vph-hmob placeholder="Mobile 04..." aria-label="Mobile" maxlength="20"> '
      + '<input type="email" data-vph-hemail placeholder="Email (optional)" aria-label="Email" maxlength="200"> '
      + '<button class="btn" data-vph-act="hostadd">Add host</button></div>'
      + '<div class="note" data-vph-msg="host-add" style="margin:8px 0 0' + (m && m.bad ? ";color:#FF6B6B" : "") + '">' + esc(m ? m.text : "") + "</div></div>";
  }
  function listHtml(d) {
    if (d.error) return '<div class="panel pad"><div class="empty" style="border:none;background:none" id="vphErr">' + esc(d.error) + "</div></div>";
    var hosts = (d.hosts || []).filter(function (h) { return h.status !== "ended"; });
    return '<div class="rowbetween" style="margin-bottom:12px"><div class="lblk" style="margin:0">Hosts on the host plan</div><span class="sp"></span>'
      + '<button class="btn ghost" id="vphRefresh">Refresh</button></div>'
      + (S.note ? '<div class="note" data-vph-note style="margin:0 0 12px' + (S.note.bad ? ";color:#FF6B6B" : "") + '">' + esc(S.note.text) + "</div>" : "")
      + '<div class="note" style="margin:0 0 12px">Trivia hosts who pay for the venues they run that are not on venueplay, '
      + esc(money(d.rate_cents)) + " a team a month. A venue with its own venueplay account adds its host free on Account &gt; People.</div>"
      + addHostHtml()
      + (hosts.length ? hosts.map(function (h) { return hostHtml(h, d.bill_timing); }).join("")
        : '<div class="panel pad"><div class="empty" style="border:none;background:none">No hosts yet.</div></div>');
  }

  /* ---- the Worker ---- */
  function token() {
    try { return root.VP.getClient().auth.getSession().then(function (r) { return (r && r.data && r.data.session && r.data.session.access_token) || ""; }); }
    catch (e) { return Promise.resolve(""); }
  }
  function post(path, body) {
    return token().then(function (t) {
      var h = { "Content-Type": "application/json" }; if (t) h.Authorization = "Bearer " + t;
      return root.fetch(API + path, { method: "POST", headers: h, body: JSON.stringify(body || {}) });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        j._status = r.status;
        if (!r.ok && !j.error) j.error = "That did not go through (" + r.status + "). Try again.";
        return j;
      });
    }).catch(function () { return { error: "Could not reach the server. Try again in a minute." }; });
  }
  function send(a) { return post(a[0], a[1]); }

  function addTab() {
    var nav = $("hqNav"); if (!nav || $("vphTab")) return;
    var b = doc.createElement("button"); b.setAttribute("data-pane", "hosts"); b.id = "vphTab"; b.hidden = true; b.textContent = "Hosts";
    var lab = $("showTestWrap"); nav.insertBefore(b, lab && lab.parentNode === nav ? lab : null);
    nav.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("button"); if (!t || !t.getAttribute("data-pane")) return;
      if (t.getAttribute("data-pane") === "hosts") {
        // hq.html's own switcher does not know this pane: hide every pane it has, and ours shows (as the help desk does).
        Array.prototype.forEach.call(doc.querySelectorAll('[id^="pane"]'), function (p) { if (p.id !== "paneHosts") p.classList.add("hidden"); });
        Array.prototype.forEach.call(nav.querySelectorAll("button[data-pane]"), function (x) { x.classList.toggle("on", x === t); });
        showPane(true); load();
      } else showPane(false);
    });
  }
  function showPane(on) { var p = $("paneHosts"); if (p) p.classList.toggle("hidden", !on); }
  function addPane() {
    if ($("paneHosts")) return;
    var host = $("paneVenues") ? $("paneVenues").parentNode : doc.body;
    var p = doc.createElement("div"); p.id = "paneHosts"; p.className = "hidden";
    p.innerHTML = "<style>.badge.vphb-on{background:rgba(53,208,127,.12);color:var(--win);border:1px solid rgba(53,208,127,.4)}"
      + ".vphtable td{vertical-align:top;overflow-wrap:anywhere}#paneHosts .filterbar{flex-wrap:wrap;gap:8px}</style>"
      + '<div id="vphBody"><div class="note">Loading hosts...</div></div>';
    host.appendChild(p);
    p.addEventListener("click", onClick);
    p.addEventListener("change", function (e) { var t = e.target; if (t && t.getAttribute && t.getAttribute("data-vph-act") === "status") act(t.getAttribute("data-host"), ACT.status(t.getAttribute("data-host"), t.value)); });
  }
  function draw() { var body = $("vphBody"); if (body && S.data) body.innerHTML = listHtml(S.data); }
  function load() {
    if (S.loading) return S.loading;
    S.loading = post("/admin/host-plan/list", {}).then(function (d) {
      S.loading = false;
      var tab = $("vphTab");
      // Switched off (404), or not for this HQ role (401/403), or not reachable: no tab at all.
      if (!d.ok) { if (tab) tab.hidden = true; return d; }
      if (tab) tab.hidden = false;
      S.data = d; draw();
      return d;
    });
    return S.loading;
  }
  function say(hostId, text, isBad) { S.msg[hostId] = { text: text, bad: !!isBad }; draw(); }
  function act(hostId, a) {
    return send(a).then(function (j) {
      /* A refusal can carry the next step (venue-link's own_billing / group_billing, migration 247): shown with it. */
      if (j.error) { say(hostId, j.error + (j.next ? " " + j.next : ""), true); return j; }
      if (a[0] === "/admin/host-plan/venue-shell") { delete REQ[hostId]; delete S.sform[hostId]; }   // went through: the next fill is a new request, an empty form
      var words = a[0] === "/admin/host-plan/venue-shell" ? shellDone(j) + (j.warning ? " " + j.warning : "") : j.warning ? j.warning : a[0] === "/admin/host-plan/bill-preview" ? previewWords(j)
        : a[0] === "/admin/host-plan/bill-record" ? "Recorded " + money(j.bill && j.bill.amount_cents) + ". Nothing was charged or sent."
        : a[0] === "/admin/host-plan/manual-billing" ? (j.plan_on ? "Hand billing is on for this host." : "Hand billing is off for this host.")
        : (a[0] === "/admin/host-plan/venue-link" || a[0] === "/admin/host-plan/venue-access") ? "Done." + brandWords(j.brand)
        : a[0] === "/admin/host-plan/host-add" ? (j.already ? "Already a host: " : "Added ") + ((j.host && j.host.trading_name) || "the host") + ", Setting up. "
            + (j.login === "existing" ? "That mobile already signs in to venueplay, so they use that login. " : "Their sign-in is that mobile. ") + "Make them Live when ready. " + (j.already ? "Nothing was sent to them." : "Nothing is sent yet. When they sign in the first time they get the welcome and accept the Terms.")
        : "Done.";
      // Host leaves L1: the venue taken off now has nobody who can run a game there, and no account. Red: HQ must act.
      var alone = a[0] === "/admin/host-plan/venue-end" && j.left_alone === true;
      if (alone) words += " " + leftAloneWords(j.venue_name);
      var carry = a[0] === "/admin/host-plan/venue-end" ? carryWords(j) : "";
      words += carry;
      // A missed month is money not charged: red, like a warning (review 30 Nov round 2, S1). So is a recorded bill with a
      // catch-up line at today's count (round 4, F1).
      var recWarn = a[0] === "/admin/host-plan/bill-record" && !j.warning ? countWarn(j) : "";
      S.msg[hostId] = { text: words + recWarn, bad: !!j.warning || !!(a[0] === "/admin/host-plan/bill-preview" && (j.missed || countWarn(j))) || !!recWarn || alone
        || !!(carry && carryBad(j)) };
      if (j.brand === "failed") S.msg[hostId].bad = true;   // the card could not be made: HQ must see it (review S3)
      if (a[0] === "/admin/host-plan/bill-preview") { S.preview[hostId] = j; draw(); return j; }
      return load().then(function () { draw(); return j; });
    });
  }
  function q(sel) { return doc.querySelector(sel); }
  function findHost(id) { var hs = (S.data && S.data.hosts) || []; for (var i = 0; i < hs.length; i++) if (hs[i].id === id) return hs[i]; return null; }
  /* HOST LEAVES L2: CLOSE HOST. The existing routes in order, one at a time: venue-end for each venue on the host's plan
     (a link already ended by an earlier, half-done tap answers 404 and counts as done), then host-save status ended,
     which the Worker refuses while any link is still active. The first other error stops it: nothing after it is sent,
     and the words say so; a second tap finishes the job. A closed host leaves the list, so the result goes in the
     tab's own note line, with a left-alone line for each venue that now has nobody. */
  function closeHost(hostId, name) {
    /* ONE AT A TIME (review S1 NICE): a second tap while a close is running does nothing; the button shows disabled. */
    if (S.closing[hostId]) return Promise.resolve();
    S.closing[hostId] = true; draw();
    function done(x) { delete S.closing[hostId]; draw(); return x; }
    /* FRESH FIRST (review S1): the venues come from the list read NOW, never the one the page loaded with, so a venue
       linked since then is taken off too, and one already taken off is not sent again. A list that cannot be read: the
       page's own list, as before (the Worker still refuses to close a host with a venue left on). */
    return load().then(function () {
      var h = findHost(hostId), venues = ((h && h.venues) || []).slice(), alone = [], told = [], toldBad = false, i = 0;
      name = name || (h && h.trading_name) || "this host";
      return ask(closeAsk(name, venues.length)).then(function (yes) {
        if (!yes) return;
        S.note = null; delete S.msg[hostId];
        /* A stop reloads the list (review S1): the venues already taken off leave the table, and a second tap starts
           from what is really there. */
        function stop(where, j) {
          S.msg[hostId] = { text: name + ": stopped " + where + ". " + j.error + (j.running === true ? CLOSE_AFTER_GAME : " Nothing after that was changed. Tap Close host again to finish.")
            + alone.map(function (n) { return " " + leftAloneWords(n); }).join(""), bad: true };
          return load().then(function () { draw(); return j; });
        }
        function next() {
          if (i >= venues.length) {
            return send(ACT.status(hostId, "ended")).then(function (j) {
              if (j.error) return stop("before the host was closed", j);
              S.note = { text: name + " is closed." + alone.map(function (n) { return " " + leftAloneWords(n); }).join("") + told.join(""), bad: alone.length > 0 || toldBad };
              return load().then(function () { draw(); return j; });
            });
          }
          var v = venues[i++];
          // A game on at this venue: a 409 running, which stops here like any other refusal (never sent with running_ok).
          return send(ACT.end(v.link_id, "HQ: host closed")).then(function (j) {
            if (j.error && j._status !== 404) return stop("at " + (v.name || "a venue"), j);
            if (j.left_alone === true) alone.push(j.venue_name || v.name);
            told.push(carryWords(j)); if (carryBad(j)) toldBad = true;
            return next();
          });
        }
        return next();
      });
    }).then(done, function (e) { done(); throw e; });
  }
  /* Take one venue off. A game on there (409 running): the Worker's words show red on the host, and HQ is asked with
     them; "Take off anyway" sends it again with running_ok, "Wait" leaves it on. */
  function endVenue(hostId, linkId, reason, quiet) {
    var a = ACT.end(linkId, reason); if (quiet === true) a[1].notify = false;
    return act(hostId, a).then(function (j) {
      if (!j || j._status !== 409 || j.running !== true) return j;
      return ask(runningAsk(j.error), RUNNING_ASK).then(function (yes) { return yes ? act(hostId, withRunningOk(a)) : j; });
    });
  }
  /* EVERY QUESTION IS ASKED ON THE PAGE (vp-ask.js, loaded by hq.html), never with the browser's own dialogs: a native
     dialog stops the whole page and a kiosk browser answers it "no" without a word (the gate's rule). Each resolves to
     the answer; with no helper on the page the answer is no, so nothing is sent. */
  function ask(m, opts) { return typeof root.vpAsk === "function" ? Promise.resolve(opts ? root.vpAsk(m, opts) : root.vpAsk(m)).then(function (y) { return y === true; }) : Promise.resolve(false); }
  /* A long ask opens at its TOP (fix 6): vpAsk puts the focus on OK, which scrolls a card taller than the screen to its
     end, so on a phone the question and the closest look-alike (line 1) opened out of sight above. The card is put back
     to its top once vpAsk has built it; OK keeps the focus (Enter still answers), HQ scrolls down to it. */
  function fromTop() { try { var t = doc && doc.getElementById && doc.getElementById("vpAskT"); if (t && t.parentNode) t.parentNode.scrollTop = 0; } catch (e) {} }
  function askFromTop(m) { var p = ask(m); Promise.resolve().then(fromTop); if (root.setTimeout) root.setTimeout(fromTop, 0); return p; }
  looksAsk.top = askFromTop;   // for the suite (T.looksAsk.top), kept off the export line
  function askText(m, v) { return typeof root.vpAskText === "function" ? Promise.resolve(root.vpAskText(m, v)) : Promise.resolve(null); }
  function onClick(e) {
    var t = e.target.closest && e.target.closest("button"); if (!t) return;
    if (t.id === "vphRefresh") { load(); return; }
    var kind = t.getAttribute("data-vph-act"); if (!kind) return;
    var row = t.closest("[data-vph-host]"), hostId = row ? row.getAttribute("data-vph-host") : "";
    if (!hostId && t.getAttribute("data-host")) hostId = t.getAttribute("data-host");
    if (kind === "plan") {
      var on = t.getAttribute("data-on") === "1";
      return ask(billingAsk(t.getAttribute("data-name") || "this host", on)).then(function (yes) {
        if (!yes) return;
        return act(hostId, ACT.plan(hostId, on));
      });
    }
    if (kind === "access") return act(hostId, ACT.access(t.getAttribute("data-link")));
    if (kind === "cardreopen") {
      var rps = t.getAttribute("data-month");
      return ask("Charge " + nextWords(hostById(hostId), rps) + " to this host's card again? The voided bill stays void; a new card bill is made at the next hourly run.").then(function (yes) { if (!yes) return; return act(hostId, ACT.cardReopen(hostId, rps)); });
    }
    if (kind === "cardstart") {
      var ch = hostById(hostId), cps = nextStart(ch);
      if (!cps) return say(hostId, billingWords(ch) || "This host's next bill could not be worked out. Refresh and try again.", true);
      return ask(cardStartAsk(t.getAttribute("data-name") || "this host", nextWords(ch, cps))).then(function (yes) { if (!yes) return; return act(hostId, ACT.cardStart(hostId, cps)); });
    }
    if (kind === "close") return closeHost(hostId, t.getAttribute("data-name"));
    /* TAKE OFF WITHOUT TELLING THE PUB (review S6): a link made by mistake, a test pub not marked as one. notify: false;
       no email and no ticket, and the trail says HQ chose it. The ordinary Take off (and Close host) always tells the pub. */
    if (kind === "endquiet") {
      var qlink = t.getAttribute("data-link");
      return ask("Take " + (t.getAttribute("data-name") || "this venue") + " off this host's plan WITHOUT telling the pub? Their access there goes too. No email to the pub and no ticket.").then(function (yes) {
        if (!yes) return;
        return endVenue(hostId, qlink, "HQ (pub not told)", true);
      });
    }
    if (kind === "end") {
      var link = t.getAttribute("data-link");
      return ask("Take " + (t.getAttribute("data-name") || "this venue") + " off this host's plan? Their access there goes too. The pub is told it can carry on with venueplay itself.").then(function (yes) {
        if (!yes) return;
        return endVenue(hostId, link, "HQ");
      });
    }
    if (kind === "link") {
      var vid = String((q('[data-vph-venue="' + hostId + '"]') || {}).value || "").trim();
      if (!UUID.test(vid)) return say(hostId, "Put in the venue's id (from its row on All venues).", true);
      var games = GAMES.map(function (g) { return g[0]; }).filter(function (g) { var b = q('[data-vph-game="' + g + '"][data-host="' + hostId + '"]'); return b && b.checked; });
      var n = parseInt((q('[data-vph-teams="' + hostId + '"]') || {}).value, 10);
      return act(hostId, ACT.link(hostId, vid, games, n));
    }
    if (kind === "shell") {
      var sf = { name: String((q('[data-vph-sname="' + hostId + '"]') || {}).value || "").trim(), suburb: String((q('[data-vph-ssub="' + hostId + '"]') || {}).value || "").trim(),
        state: (q('[data-vph-sstate="' + hostId + '"]') || {}).value || "", postcode: String((q('[data-vph-spc="' + hostId + '"]') || {}).value || "").replace(/\s/g, ""),
        kind: (q('[data-vph-skind="' + hostId + '"]') || {}).value || "", real: (q('[data-vph-sreal="' + hostId + '"]') || {}).value || "" };
      var sg = GAMES.map(function (g) { return g[0]; }).filter(function (g) { var b = q('[data-vph-sgame="' + g + '"][data-host="' + hostId + '"]'); return b && b.checked; });
      var sn = parseInt((q('[data-vph-steams="' + hostId + '"]') || {}).value, 10);
      /* A SECOND TAP while the first is asking or on its way does nothing (review S1: it sent the same form twice). The
         button is off and says so until the answer is in; the Worker also keeps two at once to one venue. */
      if (BUSY[hostId]) return;
      var bad = shellFrom(sf, sg, sn);
      if (bad) return say(hostId, bad, true);
      BUSY[hostId] = true; t.disabled = true;
      S.sform[hostId] = { f: sf, games: sg, n: sn };   // kept across a redraw, so a refusal never empties the form
      var fp = JSON.stringify([sf.name, sf.suburb, sf.state, sf.postcode, sf.kind, sf.real, sg, sn]);
      var free = function () { BUSY[hostId] = false; t.disabled = false; draw(); };
      /* Each "is it a different pub?" asked once; a yes resends the SAME request id (the refused one wrote nothing)
         with that answer as an exact true: confirm_different for 'unsure', not_same for a look-alike. */
      var flags = {};
      var send = function () { var a2 = ACT.shell(hostId, sf, sg, sn, reqId(hostId, fp)); for (var k in flags) a2[1][k] = true; return act(hostId, a2); };
      var follow = function (j) {
        if (j && j.code === "shell_unsure" && !flags.confirm_different) {
          return ask(unsureAsk(j), UNSURE_BUTTONS).then(function (y1) {
            if (!y1) return j;
            flags.confirm_different = true; return send().then(follow);
          });
        }
        if (!j || j.code !== "shell_looks_like" || flags.not_same) return j;
        return askFromTop(looksAsk(sf.name, j.looks_like || "a pub", j.existing, j.look_alikes)).then(function (y2) {
          if (!y2) return j;
          flags.not_same = true; return send().then(follow);
        });
      };
      return ask(shellAsk(t.getAttribute("data-name") || "this host", sf)).then(function (yes) {
        if (!yes) return;
        return send().then(follow);
      }).then(function (r) { free(); return r; }, function (e) { free(); throw e; });
    }
    if (kind === "hostadd") {
      var hn = String((q("[data-vph-hname]") || {}).value || "").trim(), hb = String((q("[data-vph-hbiz]") || {}).value || "").trim();
      var hm = String((q("[data-vph-hmob]") || {}).value || "").trim(), he = String((q("[data-vph-hemail]") || {}).value || "").trim();
      if (!hn || !hb || !hm) return say("host-add", "Type their name, their trivia business name and their mobile.", true);
      if (BUSY["host-add"]) return;
      BUSY["host-add"] = true; t.disabled = true;
      var freeH = function () { BUSY["host-add"] = false; t.disabled = false; };
      return ask("Add " + hb + " as a host, signing in with " + hm + "? They start as Setting up. Nothing is sent to them.").then(function (yes) {
        if (!yes) return;
        return act("host-add", ACT.hostAdd(hn, hb, hm, he));
      }).then(function (r) { freeH(); return r; }, function (e) { freeH(); throw e; });
    }
    if (kind === "preview") {
      var ps = (q('[data-vph-ps="' + hostId + '"]') || {}).value, pe = (q('[data-vph-pe="' + hostId + '"]') || {}).value;
      return act(hostId, ACT.preview(hostId, ps, pe));
    }
    if (kind === "record") {
      var r = recordFrom(hostId, (q('[data-vph-ps="' + hostId + '"]') || {}).value, (q('[data-vph-pe="' + hostId + '"]') || {}).value,
        (q('[data-vph-amt="' + hostId + '"]') || {}).value, (q('[data-vph-ref="' + hostId + '"]') || {}).value);
      if (r.error) return say(hostId, r.error, true);
      var pv = S.preview[hostId], same = pv && pv.period_start === r.act[1].period_start;
      var miss = (same && pv.missed && pv.missed.words ? " " + pv.missed.words : "") + (same ? countWarn(pv) : "");
      /* A catch-up line at today's count needs its own yes (round 4, F1). Known from this tab's preview: asked now. Not
         known (a reload, a second tab): the Worker refuses with count_warnings, and the same question is asked then. */
      var pw = same ? (pv.count_warnings || []) : [];
      return ask("Record a bill of " + money(r.act[1].amount_cents) + " for " + r.act[1].period_start + " to " + r.act[1].period_end + "? Nothing is charged or sent." + miss).then(function (yes) {
        if (!yes) return;
        if (pw.length) return ask(countAsk(pw)).then(function (ok) { if (!ok) return; return act(hostId, withCountOk(r.act)); });
        return act(hostId, r.act).then(function (j) {
          if (!j || j._status !== 409 || !j.needs_today_count_ok || !(j.count_warnings || []).length) return j;
          return ask(countAsk(j.count_warnings)).then(function (ok) { return ok ? act(hostId, withCountOk(r.act)) : j; });
        });
      });
    }
    if (kind === "recordmissed") {
      var mps = t.getAttribute("data-ps"), mpe = t.getAttribute("data-pe"), mw = t.getAttribute("data-words") || mps, bk = "missed:" + hostId;
      var mref = String((q('[data-vph-ref="' + hostId + '"]') || {}).value || "").trim();
      if (BUSY[bk]) return;
      BUSY[bk] = true;
      var pa = ACT.missedPreview(hostId, mps, mpe);
      return post(pa[0], pa[1]).then(function (j) {
        if (!j || j.error || !(j.total_cents > 0)) return say(hostId, (j && j.error) || "Nothing to bill for " + mw + ".", true);
        return ask(missedAsk(j, mw)).then(function (yes) {
          if (!yes) return;
          return askText("Why is this bill being recorded late? It is kept on the bill.", "").then(function (typed) {
            var why = String(typed || "").trim();
            if (why === "") return;
            var a = ACT.missedRecord(hostId, mps, mpe, j.total_cents, mref, why);
            return act(hostId, (j.count_warnings || []).length ? withCountOk(a) : a);
          });
        });
      }).then(function (r) { BUSY[bk] = false; return r; }, function (e) { BUSY[bk] = false; throw e; });
    }
    if (kind === "bstatus") {
      var to = t.getAttribute("data-to"), billId = t.getAttribute("data-bill");
      if (to !== "void") return act(hostId, ACT.bstatus(billId, to, ""));
      var warn = voidWarning(findBill(billId));
      return (warn ? ask(warn) : Promise.resolve(true)).then(function (go) {
        if (!go) return;
        return askText("Void this bill? It stays on record as void and cannot be undone. Say why:", "").then(function (typed) {
          var why = String(typed || "").trim();
          if (!why) return;
          return act(hostId, ACT.bstatus(billId, to, why));
        });
      });
    }
  }
  function start() {
    if (!$("hqNav")) return;
    addTab(); addPane();
    var tries = 0;
    (function wait() {
      try { if (root.VP && root.VP.getClient) { token().then(function (t) { if (t) load(); else if (tries++ < 40) root.setTimeout(wait, 500); }); return; } } catch (e) {}
      if (tries++ < 40) root.setTimeout(wait, 500);
    })();
  }

  root.VPHostsHQ = { load: load, _t: { S: S, listHtml: listHtml, hostHtml: hostHtml, ACT: ACT, act: act, onClick: onClick, cents: cents, recordFrom: recordFrom, previewWords: previewWords, busyWords: busyWords, voidWarning: voidWarning, countAsk: countAsk, missedAsk: missedAsk, billingSwitchHtml: billingSwitchHtml, billingAskWords: billingAsk, hqTvName: hqTvName, brandWords: brandWords, shellHtml: shellHtml, addHostHtml: addHostHtml, shellFrom: shellFrom, shellAsk: shellAsk, shellDone: shellDone, reqId: reqId, REQ: REQ, BUSY: BUSY, looksAsk: looksAsk, venueTags: venueTags, closeHost: closeHost, endVenue: endVenue, withRunningOk: withRunningOk, runningAsk: runningAsk, closeAsk: closeAsk, leftAloneWords: leftAloneWords } };
  if (doc && doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start); else if (doc) start();
})(typeof window !== "undefined" ? window : this);
