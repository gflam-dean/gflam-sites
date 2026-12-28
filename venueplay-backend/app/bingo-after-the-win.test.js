/* WHAT HAPPENS AFTER SOMEBODY WINS. Driven through the real console, venueplay/app/index.html.

   Found on 12 Sep 2026 by driving the live console by hand: every bingo suite in the repo
   stops at the claim. bingo-win.test.js decides whether a ticket has won. bingo-console.test.js
   keeps the buttons still and asks the server for the headcount. NOTHING drove the host past
   "Confirm winner", and the end of a game is where the room is loudest and the prize is handed
   over. It works today (the wall read "WE HAVE A WINNER ... Card #332" and the winner's phone
   read "YOU WON!") and nothing in the gate would have noticed if it stopped.

   WHY THE ASSERTIONS ARE ABOUT MESSAGES. Broadcast bingo has no game server. The wall and every
   phone in the room are driven ENTIRELY by what this console sends on the venue channel, so a
   console whose own DOM is perfect and whose winner message is malformed is a silent room. send()
   is stubbed to capture, and the shape of each message is the thing under test.

   THREE THINGS THAT ARE TRUE AND EACH COST SOMETHING:
     - "Announce the win" is a DISABLED label on the Next number button, not a button. Anything
       waiting for it to be pressed waits forever. The only way out of the win state is the two
       buttons on the claim card.
     - The claim card is re-rendered on every state change (innerHTML is replaced), so a handler
       bound to a button dies on the next render. The listener is delegated to #claimQueue. This
       suite clicks through that listener, after several re-renders, or it proves nothing.
     - nextBall() refuses while a win is unannounced and says so, because the tie window is pinned
       to the ball the claim landed on and calling past it makes the console deaf.

   The real functions are lifted out of the page rather than restated, for the reason
   bingo-console.test.js gives: a copy keeps passing while the page changes underneath it.

   Run: jsc venueplay-backend/app/bingo-after-the-win.test.js
*/
var bad = 0, pass = 0;
function ok(n, c, extra){
  if (c) { pass++; print("  ok   " + n); }
  else { bad++; print("  FAIL " + n + (extra ? "   " + extra : "")); }
}

var CANDIDATES = ["venueplay/app/index.html", "index.html", "./index.html"];
var html = null;
for (var ci = 0; ci < CANDIDATES.length; ci++) {
  try { var t = readFile(CANDIDATES[ci]); if (t && t.length > 40000) { html = t; break; } } catch (e) {}
}
if (html === null) { print("FAIL could not find the bingo console index.html"); throw new Error("no source"); }
/* The console loads /app/vp-draw.js, its regulated bingo rules (19 Oct 2026): the claim rule and the
   strips are there now, so they are run from there, the file the page actually loads. */
var DRAW_SRC = readFile("venueplay/app/vp-draw.js");

function grab(name){
  var i = html.indexOf("function " + name + "(");
  if (i < 0) return null;
  var d = 0, started = false;
  for (var j = i; j < html.length; j++) {
    if (html[j] === "{") { d++; started = true; }
    else if (html[j] === "}") { d--; if (started && d === 0) return html.slice(i, j + 1); }
  }
  return null;
}
function grabLine(prefix){
  var i = html.indexOf(prefix); if (i < 0) return null;
  var j = html.indexOf("\n", i); return html.slice(i, j < 0 ? html.length : j);
}
/* The delegated listener is a statement, not a function, so it is taken by balancing the
   parentheses of the addEventListener call itself. */
function grabCall(prefix){
  var i = html.indexOf(prefix); if (i < 0) return null;
  var k = html.indexOf("(", html.indexOf(".addEventListener", i));   // the call's own parenthesis, whatever the prefix carries after it
  if (k < 0) return null;
  var d = 0;
  for (var j = k; j < html.length; j++) {
    if (html[j] === "(") d++;
    else if (html[j] === ")") { d--; if (d === 0) return html.slice(i, j + 1) + ";"; }
  }
  return null;
}

print("== the end of a game is still written in the console ==");
/* A venue's own patterns (24 Oct 2026) run through the same paths: the name of any pattern, what a claim
   tells the server, the names every broadcast carries, and Back to the last game. */
var CUSTOM = { available:false, canEdit:false, list:[], loaded:false };
var NEW_PAT = "__newpat";
var NEED = ["isCustomKey", "customById", "patInfo", "patName", "rememberPat", "patWire", "patLook", "attachPats", "customOptionsHtml", "syncUndoNewGame",
            "isCalled", "checkPattern",
            /* wallPrize (Jobs row 1141, 5 Dec 2026): what the screens are told the prize is. sendState, winnerMsg and
               announce send the prize through it, so it is lifted beside them (the real one, not a stand-in). */
            "calledArray", "seatOpen", "isSeated", "playerCount", "shownName", "wallPrize", "sendState", "sendClaimPending",
            "winnerNames", "renderClaimCard", "renderClaimQueue", "syncNextBtn",
            "nextPattern", "hostConfirm", "hostConfirmAll", "hostReject", "winnerMsg", "winShownWid", "showConfirmedWin", "confirmWinner",
            "announce", "keepPlaying", "finishGame", "nextBall", "endGame", "onMsg", "onPhoneMsg",
            "gameOpenHere",
            /* The server checks every claim since 19 Oct 2026. This suite has no server (no draw, no
               VP), so each claim is checked on the tablet, which is the console with the Worker down:
               the same verdict, the same queue, labelled. bingo-server-tickets.js runs the server half. */
            "dealPending", "claimsChecking", "claimRef", "ticketOf", "claimCheck", "claimShown", "claimDone",
            "claimShow", "claimRefuse", "claimVerdict", "claimOnTablet", "claimRetrySoon", "recordDecision",
            "flushClaimLog", "finishDrawRecord", "ticketToGo", "handProgress", "prizeFor", "claimHolders", "notePrize", "cryptoInt", "isRefusal", "serverRefused", "tabletMayStandIn", "standInOrWait", "claimRefusedByServer"];
/* onMsg is now a gate in front of onPhoneMsg (vp-phonekey.js, 20 Sep 2026). This suite is about
   what happens AFTER a message is believed, so there is no VPPhoneKey here and the gate hands
   everything straight through, exactly as the page does when that script fails to load.
   Who is believed is tools/test-phones-cannot-be-impersonated.js. */
var window = this, _phoneChain = Promise.resolve();
/* Seating (14 Oct 2026): this room has no server session, so every phone is seated, which is the
   console with the Worker down. Asking the server is seatTick's business, not this suite's. */
function seatSoon(){}
var BPRIZES = {};   // the venue's saved prize per pattern (1 Nov 2026); none saved here
var TIMERS = [];
var setTimeout = function(f, ms){ TIMERS.push({ f:f, ms:ms }); return TIMERS.length; };   // held, run by hand below
var clearTimeout = function(){};
var SRC = {}, missing = [];
NEED.forEach(function(n){ SRC[n] = grab(n); if (!SRC[n]) missing.push(n); });
ok("every function the end of a game runs through is still there", missing.length === 0, missing.join(", "));

var LISTENER = grabCall('$("claimQueue").addEventListener("click"');   // the click one: a change listener for the next-pattern list sits above it (24 Oct 2026)
ok("the claim queue still has a listener on it", !!LISTENER);

var PAT_NAMES_SRC = grabLine("var PATTERN_NAMES={");
var ALL_PAT_SRC = grabLine("var ALL_PATTERNS=[");
ok("the pattern names and the pattern list are still there", !!PAT_NAMES_SRC && !!ALL_PAT_SRC);
if (missing.length || !LISTENER || !PAT_NAMES_SRC || !ALL_PAT_SRC) {
  print(""); print(bad + " OF " + (pass + bad) + " CHECKS FAILED"); throw new Error("missing source");
}

/* ---------------- a DOM small enough to run the end of a game and nothing more ---------------- */
var made = {};
function el(id){
  var raw = "";
  var node = {
    id: id || "", textContent: "", value: "", disabled: false, style: { display:"", borderColor:"" },
    children: [], _on: {},
    appendChild: function(n){ this.children.push(n); },
    addEventListener: function(ev, fn){ this._on[ev] = this._on[ev] || []; this._on[ev].push(fn); },
    classList: {
      _s: {},
      add: function(c){ this._s[c] = true; },
      remove: function(c){ delete this._s[c]; },
      toggle: function(c, on){ if (on) this._s[c] = true; else delete this._s[c]; },
      contains: function(c){ return !!this._s[c]; }
    }
  };
  // innerHTML EMPTIES the element, exactly as a browser does. Without that, a listener bound to a
  // button would look like it survived a re-render, and this suite exists to catch that.
  Object.defineProperty(node, "innerHTML", {
    get: function(){ return raw; },
    set: function(v){ raw = String(v); node.children = []; }
  });
  return node;
}
function $(id){ if (!made[id]) made[id] = el(id); return made[id]; }
var document = { createElement: function(){ return el(); } };
function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){
  return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }

var MSGS = [];
function send(o){ MSGS.push(o); }
function sent(t){ return MSGS.filter(function(m){ return m.t === t; }); }
function lastOf(t){ var l = sent(t); return l.length ? l[l.length-1] : null; }

var saves = 0;      function saveGame(){ saves++; }
var toasts = [];    function showToast(m){ toasts.push(m); }
var chimes = 0;     function claimChime(){ chimes++; }
var dealt = 0;      function dealCards(){ dealt++; }
var pushedCards = 0;
function sendCards(pid){ pushedCards++; var p = G.players[pid]; if (!p || !p.cards) return;
  send({ t:"cards", pid:pid, cards:p.cards.map(function(c){ return { cells:c.card, cardNo:c.cardNo }; }) }); }
function sendPlayers(){ send({ t:"players", count: playerCount() }); }
var VP_HOLD = { busy: function(){ return false; }, hold: function(){}, release: function(){} };
var window = { VP_HOLD: VP_HOLD };
(new Function("window", DRAW_SRC))(window);
var MAX_TIE = 8;
var CLAIM_CALL_MS = 4000, CLAIM_RETRY_MS = 5000, _claimRetryT = 0, _logBusy = false, _logT = 0; var NO_STAND_IN = "wait", __ctx = { venue: { au_state: "QLD" } }; function setCoach(){}
var crypto = { getRandomValues: function(a){ for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 4294967296); return a; } };
/* A guard that has been taken out must produce a NAMED red line, not an exception from a
   stub. So the server is a counter and a promise that never settles: nextBall gets all the
   way through, no ball lands, and the checks below say which guard went missing. */
var ballRequests = 0;
function serverBall(){ ballRequests++; return { then: function(){ return this; } }; }
function reportLocalBall(){}
function goLocalDraw(){}
function drawFromPool(){ throw new Error("nextBall drew a ball: a guard let it through"); }
function commitBall(){ throw new Error("nextBall committed a ball: a guard let it through"); }
function tvHere(){}
function renderLive(){ renderClaimQueue(); }
var consoleRenders = 0;
// The real renderConsole reaches renderClaimQueue through renderLive, which is the only part of
// it this suite is about. Everything else it does is board, player list and coach line.
function renderConsole(){ consoleRenders++; if (G.status === "running") renderLive(); }
function updateBoard(){}
/* endGame runs on past the winner into closing the session, the report and the night card.
   None of that is what this suite is about, so it is stubbed to counters. They are counters
   rather than empty functions because "ended the night" has to be distinguishable from
   "threw before it got there": a test that cannot tell those apart passes on a console that
   crashed. */
var guardsCleared = 0;  function clearCallGuards(){ guardsCleared++; }
var reports = 0;        function postReport(){ reports++; }
var nightCards = 0;     function showNightCard(){ nightCards++; }
var overageAcked = false, overageApproved = 0;

var G;
eval(PAT_NAMES_SRC); eval(ALL_PAT_SRC);
var END_SRC = grabLine("var END_ARM_MS=");
ok("the End game double tap times are still there", /END_BOUNCE_MS=\d+/.test(END_SRC || ""));
eval(END_SRC || "");
/* The second tap of End game counts only after END_BOUNCE_MS (28 Dec 2026): a deliberate tap comes later than that. */
function laterTap(){ G._endAsked -= END_BOUNCE_MS + 100; endGame(); }
// eval at GLOBAL scope: inside a callback these become locals and the page's own functions
// cannot see each other, which reads exactly like a missing function.
eval(NEED.map(function(n){ return SRC[n]; }).join("\n"));
eval(LISTENER);

var listenerBinds = $("claimQueue")._on.click ? $("claimQueue")._on.click.length : 0;
ok("the listener is delegated to the claim queue itself, bound once at load", listenerBinds === 1,
   listenerBinds + " click handlers on #claimQueue");
ok("no button carries its own listener, so a re-render cannot unwire the host",
   SRC.renderClaimQueue.indexOf("addEventListener") < 0,
   "renderClaimQueue replaces its own innerHTML on every state change");

/* Click the way a host does: find the button in the markup the console actually rendered, and
   put it through the delegated listener. A button that is not in the markup cannot be clicked. */
function findBtn(act, i){
  var q = $("claimQueue").innerHTML, re = /<button[^>]*>/g, m;
  while ((m = re.exec(q))) {
    var a = /data-act="([a-z]+)"/.exec(m[0]); if (!a || a[1] !== act) continue;
    var d = /data-i="(\d+)"/.exec(m[0]);
    if (i != null && (!d || parseInt(d[1], 10) !== i)) continue;
    return { act:a[1], i:(d ? d[1] : null) };
  }
  return null;
}
function click(act, i){
  var b = findBtn(act, i);
  if (!b) return false;
  var node = { getAttribute: function(k){ return k === "data-act" ? b.act : (k === "data-i" ? b.i : null); } };
  node.closest = function(){ return node; };
  $("claimQueue")._on.click[0]({ target: node });
  return true;
}
/* keepPlaying reads the select and the input the win card rendered. Take their values OUT OF THAT
   MARKUP, so the default next pattern under test is the one the host is actually shown. */
function syncWinCardControls(){
  var q = $("claimQueue").innerHTML;
  var s = /<option value="([a-z]+)" selected>/.exec(q);
  $("nextPatternSel").value = s ? s[1] : "";
  var p = /id="nextPrizeIn" value="([^"]*)"/.exec(q);
  $("nextPrizeIn").value = p ? p[1] : "";
}

/* ---------------- a real ticket, and a room ---------------- */
var CARD_A = [[ 4, 0,23, 0,45, 0,67, 0,88],
              [ 0,12,26,34, 0,58, 0,71, 0],
              [ 9, 0, 0,38,49,54, 0,79,90]];
var CARD_B = [[ 4, 0,23, 0,45, 0,67, 0,88],
              [ 0,15,27,35, 0,59, 0,72, 0],
              [ 8, 0, 0,39,48,55, 0,78,89]];
var CARD_C = [[ 1, 0,22, 0,44, 0,66, 0,81],
              [ 0,16,28,36, 0,57, 0,73, 0],
              [ 7, 0, 0,37,47,56, 0,77,82]];   // wins nothing on this draw
var DRAW = [4, 23, 45, 67, 88];                 // the last ball completes the top row of A and B

function room(cards){
  G = { code:"TUGUN", status:"running", pattern:"one", prize:"$100 house", defaultCards:1,
        allowEarly:false, paidMode:"", draw:DRAW.slice(), idx:DRAW.length-1, called:{},
        pool:[], players:{}, order:[], claims:[], claimIdx:-1, claimSeq:0, won:false,
        lastWins:[], prizesWon:[], startedAt:"2026-09-12T10:00:00Z", joinCode:"4821", sessionId:"s1" };
  for (var i = 0; i < DRAW.length; i++) G.called[DRAW[i]] = true;
  Object.keys(cards).forEach(function(pid){
    // seatSid: the server knows this phone in session s1 (14 Oct 2026), so it is dealt and heard.
    G.players[pid] = { name: cards[pid].name, cards: [{ card: cards[pid].card, cardNo: cards[pid].no }], paid: 0, seatSid: "s1" };
    G.order.push(pid);
  });
  MSGS = []; toasts = []; saves = 0; chimes = 0; dealt = 0; pushedCards = 0; consoleRenders = 0;
  made.claimQueue.innerHTML = "";
}

/* ================= 1. ONE WINNER, ALL THE WAY THROUGH ================= */
print("");
print("== a claim arrives, the host confirms, and nothing is announced yet ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });
ok("the claim is queued against the ball it was called on", G.claims.length === 1 && G.claimIdx === G.idx,
   G.claims.length + " claim(s), claimIdx " + G.claimIdx + " vs idx " + G.idx);
ok("the wall is told a bingo has been called", !!lastOf("claim_pending"), MSGS.map(function(m){return m.t;}).join(","));
ok("and it names who called", (lastOf("claim_pending")||{}).name === "Kate");
ok("the tablet chimes so the host looks up", chimes === 1, String(chimes));
var qHtml = $("claimQueue").innerHTML;
ok("the host is shown a Confirm winner button", !!findBtn("confirm", 0), qHtml.slice(0, 120));
ok("the card names the player and the ticket", qHtml.indexOf("Kate") >= 0 && qHtml.indexOf("#332") >= 0);
/* A claim that is not a win: Confirm stayed green, disabled, and read as tappable (live audit, 19 Oct 2026). */
(function(){
  var c = G.claims[0], was = c.valid; c.valid = false; renderClaimQueue();
  var b = /<button class="btn win" data-act="confirm"[^>]*>([^<]*)</.exec($("claimQueue").innerHTML);
  ok("a claim that is not a win: Confirm is disabled and says Not a win yet", !!b && / disabled/.test(b[0]) && b[1] === "Not a win yet", b && b[0] + b[1]);
  ok("and a disabled Confirm is grey, not green", /\.btn\.win:disabled\{background:rgba\(255,255,255,\.14\)/.test(html));
  c.valid = was; renderClaimQueue();
  var b2 = /<button class="btn win" data-act="confirm"[^>]*>([^<]*)</.exec($("claimQueue").innerHTML);
  ok("CONTROL: a valid claim still reads Confirm winner", !!b2 && b2[1] === "Confirm winner", b2 && b2[1]);
})();

MSGS = [];
ok("the host taps Confirm winner and it goes through the delegated listener", click("confirm", 0));
ok("the winner is confirmed", G.lastWins.length === 1 && G.lastWins[0].name === "Kate");
ok("and the queue is empty", G.claims.length === 0);
/* CHANGED ON PURPOSE (Dean, live, 6 Nov 2026): this used to require that NOTHING went out on Confirm alone,
   and the room sat on "BINGO? Checking the card" while the host read the win out. Confirm now puts the win
   up at once (held, cont false); the host still chooses play on or finish, and nothing else is sent. */
ok("Confirm winner puts the win on every screen at once, held (cont false), and nothing else goes out",
   MSGS.length === 1 && MSGS[0].t === "winner" && MSGS[0].held === true && MSGS[0].cont === false && MSGS[0].name === "Kate" && !!MSGS[0].wid,
   MSGS.map(function(m){ return m.t; }).join(","));
ok("and no prize is recorded yet: that waits for the host's choice", G.prizesWon.length === 0, JSON.stringify(G.prizesWon));

print("== the Next number button becomes a label, not a way out ==");
ok("the big button is disabled while a win is unannounced", $("nextBtn").disabled === true);
ok("and it says what to do instead (25 Sep 2026: it used to read Announce the win, and was pressed)", $("nextBtn").textContent === "Winner confirmed: keep playing or finish, below",
   "got '" + $("nextBtn").textContent + "'");
ok("and it is drawn as a notice, not a greyed-out button (live audit, 19 Oct 2026: it looked dead and was tapped)",
   $("nextBtn").classList.contains("notice") && /#nextBtn\.notice\{background:none;border:1px dashed/.test(html));
MSGS = []; toasts = [];
nextBall();
ok("tapping it draws no ball", G.draw.length === DRAW.length && MSGS.length === 0);
ok("and the console SAYS why, rather than doing nothing",
   toasts.length === 1 && toasts[0].indexOf("Announce the win first") === 0, toasts.join(" / "));
ok("it never even asks the server for a ball", ballRequests === 0, String(ballRequests));
ok("and the button still says so afterwards",
   $("nextBtn").textContent === "Winner confirmed: keep playing or finish, below", "'" + $("nextBtn").textContent + "'");

print("== the win state offers exactly two ways out ==");
var win = $("claimQueue").innerHTML;
ok("the win card is up", win.indexOf("Kate won One line") >= 0, win.slice(0, 160));
ok("Keep playing is offered", !!findBtn("keepplaying"));
ok("Finish game is offered", !!findBtn("finish"));
ok("Confirm winner is gone, so there is nothing left to confirm", !findBtn("confirm"));
ok("it says the tickets and the numbers are kept", win.indexOf("Same tickets, same numbers") >= 0);
ok("the next pattern is pre-picked as the natural one after a line",
   /<option value="two" selected>/.test(win), win.slice(win.indexOf("nextPatternSel"), win.indexOf("nextPatternSel")+220));
ok("and the pattern just won is not offered again", win.indexOf('<option value="one"') < 0);
ok("the prize field carries this game's prize forward", /id="nextPrizeIn" value="\$100 house"/.test(win));

print("== Finish game leaves the win state and broadcasts the finish ==");
MSGS = [];
ok("the host taps Finish game", click("finish"));
var w = lastOf("winner");
ok("a winner message goes out", !!w, MSGS.map(function(m){ return m.t; }).join(","));
ok("exactly one message: the finish is the announcement", MSGS.length === 1, String(MSGS.length));
ok("it names the winner", w && w.name === "Kate" && w.pid === "p1");
ok("it carries the card number the wall prints", w && w.cardNo === 332, w && String(w.cardNo));
ok("it names the pattern that was won", w && w.pattern === "one");
ok("it carries the prize for that stage", w && w.prize === "$100 house", w && w.prize);
ok("winners[] carries the whole result, so a screen never has to guess",
   w && w.winners && w.winners.length === 1 && w.winners[0].name === "Kate");
ok("it is not a shared win", w && w.shared === false);
ok("cont is FALSE, which is how the wall knows the game is over", w && w.cont === false, w && String(w.cont));
ok("and there is no next pattern on it", w && w.next === undefined && w.nextPrize === undefined);
ok("the game is marked done", G.won === true);
ok("the confirmed list is cleared, so it cannot be announced twice", G.lastWins.length === 0);
ok("the tie window on that ball is shut", G.claimIdx === -1);
ok("the prize is on the record for the report", G.prizesWon.length === 1 &&
   G.prizesWon[0].winner_name === "Kate" && G.prizesWon[0].prize === "$100 house" &&
   G.prizesWon[0].card_no === 332 && G.prizesWon[0].shared === false,
   JSON.stringify(G.prizesWon));
ok("the console left the win state", !findBtn("finish") && !findBtn("keepplaying"),
   $("claimQueue").innerHTML.slice(0, 120));
ok("and the big button says the game is done, not Next number",
   $("nextBtn").disabled === true && $("nextBtn").textContent === "Game done",
   "'" + $("nextBtn").textContent + "'");
MSGS = []; toasts = [];
nextBall();
ok("a tap after the finish still draws no ball",
   MSGS.length === 0 && G.draw.length === DRAW.length && ballRequests === 0);
ok("and says the game is done", toasts.length === 1 && toasts[0].indexOf("That game is done") === 0, toasts.join(" / "));

/* ================= 2. KEEP PLAYING ================= */
print("");
print("== Keep playing starts a new pattern and KEEPS the tickets and the numbers ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
var TICKETS_BEFORE = G.players.p1.cards;
onMsg({ t:"claim", pid:"p1", cardNo:332 });
click("confirm", 0);
syncWinCardControls();
var drawBefore = G.draw.join(","), calledBefore = Object.keys(G.called).sort().join(",");
MSGS = [];
ok("the host taps Keep playing", click("keepplaying"));

var kw = lastOf("winner"), ks = lastOf("state");
ok("the win is announced first", !!kw);
ok("cont is TRUE, so the wall celebrates and goes back to the board", kw && kw.cont === true);
ok("the message carries the pattern the room plays for next", kw && kw.next === "two", kw && String(kw.next));
ok("and the prize for it", kw && kw.nextPrize === "$100 house", kw && String(kw.nextPrize));
ok("the announcement still carries the prize for the stage just WON, not the next one",
   kw && kw.prize === "$100 house" && kw.pattern === "one");
ok("a state message follows, so every phone repaints straight away", !!ks);
ok("the state names the new pattern", ks && ks.pattern === "two", ks && ks.pattern);
ok("the game is live again", ks && ks.active === true && G.won === false);

ok("THE CALLED NUMBERS ARE KEPT on the console", G.draw.join(",") === drawBefore &&
   Object.keys(G.called).sort().join(",") === calledBefore, G.draw.join(","));
ok("and the state message carries them, so no screen clears its board",
   ks && ks.called.join(",") === drawBefore, ks && ks.called.join(","));
ok("THE TICKETS ARE KEPT: the same ticket objects, untouched",
   G.players.p1.cards === TICKETS_BEFORE && G.players.p1.cards[0].cardNo === 332);
ok("nobody is re-dealt", dealt === 0 && pushedCards === 0, dealt + " deal(s), " + pushedCards + " card push(es)");
ok("no new game is broadcast: a started or a mode message here would reset every phone",
   sent("started").length === 0 && sent("mode").length === 0 && sent("cards").length === 0,
   MSGS.map(function(m){ return m.t; }).join(","));
ok("keepPlaying itself never deals", SRC.keepPlaying.indexOf("dealCards") < 0 &&
   SRC.keepPlaying.indexOf("freshPool") < 0);
ok("the stage just won is on the record against ITS prize", G.prizesWon.length === 1 &&
   G.prizesWon[0].pattern === "one" && G.prizesWon[0].prize === "$100 house");
ok("the console left the win state and is waiting for claims again",
   !findBtn("finish") && !findBtn("keepplaying") &&
   $("claimQueue").innerHTML.indexOf("No claims yet") >= 0, $("claimQueue").innerHTML.slice(0, 100));
ok("and the big button is live again", $("nextBtn").disabled === false &&
   $("nextBtn").textContent === "Next number", "'" + $("nextBtn").textContent + "'");
MSGS = [];
ok("a claim on the NEW pattern is now taken", (function(){
  G.called[12] = true; G.called[26] = true; G.called[34] = true; G.called[58] = true; G.called[71] = true;
  G.draw = G.draw.concat([12,26,34,58,71]); G.idx = G.draw.length - 1;
  onMsg({ t:"claim", pid:"p1", cardNo:332 });
  return G.claims.length === 1;
})(), G.claims.length + " claim(s) after two lines completed");

print("== the host is given a DIFFERENT next pattern and it is honoured ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });
click("confirm", 0);
$("nextPatternSel").value = "corners"; $("nextPrizeIn").value = "$300 jackpot";
MSGS = [];
click("keepplaying");
ok("the pattern the host chose is what goes out", (lastOf("winner")||{}).next === "corners");
ok("and the prize they typed", (lastOf("winner")||{}).nextPrize === "$300 jackpot");
ok("the console is playing for it", G.pattern === "corners" && G.prize === "$300 jackpot");
ok("the state message agrees", (lastOf("state")||{}).pattern === "corners" &&
   (lastOf("state")||{}).prize === "$300 jackpot");

/* ================= 3. TWO WINNERS ON THE SAME BALL ================= */
print("");
print("== two people call on the same number, and a tie splits the prize ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 }, p2: { name:"Sam", card:CARD_B, no:87 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });
onMsg({ t:"claim", pid:"p2", cardNo:87 });
ok("both claims are queued", G.claims.length === 2, String(G.claims.length));
ok("they are on the same ball", G.claimIdx === G.idx);
var cp = lastOf("claim_pending");
ok("the wall names both callers", cp && cp.names && cp.names.length === 2 &&
   cp.names.join(",") === "Kate,Sam", JSON.stringify(cp && cp.names));
var tie = $("claimQueue").innerHTML;
ok("the console says it is a tie, on the number it happened on",
   tie.indexOf("2 called on number 88") >= 0, tie.slice(0, 200));
ok("and that a tie splits the prize", tie.indexOf("a tie splits the prize") >= 0);
ok("one button settles it", !!findBtn("confirmall"));
ok("the split button names how many are valid", tie.indexOf("Split between the 2 valid") >= 0);

MSGS = [];
ok("the host taps the split button", click("confirmall"));
ok("both are confirmed", G.lastWins.length === 2 && G.claims.length === 0,
   G.lastWins.length + " win(s), " + G.claims.length + " claim(s)");
/* CHANGED ON PURPOSE (Dean, live, 6 Nov 2026): the split goes up at once, as ONE win with both names. */
ok("the split goes on every screen at once, one held win naming both, shared", MSGS.length === 1 && MSGS[0].t === "winner" &&
   MSGS[0].held === true && MSGS[0].shared === true && MSGS[0].winners.length === 2, MSGS.map(function(m){ return m.t; }).join(","));
var tw = $("claimQueue").innerHTML;
ok("the win card names both winners", tw.indexOf("Kate and Sam won One line") >= 0, tw.slice(0, 200));
ok("and says the prize is shared", tw.indexOf("2 winners share the prize") >= 0);

MSGS = [];
click("finish");
var t2 = lastOf("winner");
ok("the winner message says it is shared", t2 && t2.shared === true);
ok("winners[] carries both", t2 && t2.winners.length === 2 &&
   t2.winners[0].name === "Kate" && t2.winners[1].name === "Sam", JSON.stringify(t2 && t2.winners));
ok("each winner keeps their own card number, which is what they claim on",
   t2 && t2.winners[0].cardNo === 332 && t2.winners[1].cardNo === 87);
ok("the legacy top-level fields name the FIRST caller, for a screen on the old shape",
   t2 && t2.name === "Kate" && t2.cardNo === 332);
ok("the game is done", G.won === true && G.lastWins.length === 0);
ok("both prizes are on the record, both flagged shared", G.prizesWon.length === 2 &&
   G.prizesWon[0].shared === true && G.prizesWon[1].shared === true, JSON.stringify(G.prizesWon));

print("== a tie announces in CALL order, not in the order the host tapped ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 }, p2: { name:"Sam", card:CARD_B, no:87 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });   // Kate shouted first
onMsg({ t:"claim", pid:"p2", cardNo:87 });
ok("the host serves Sam first, because Sam is at the bar", click("confirm", 1));
ok("Sam is confirmed first", G.lastWins.length === 1 && G.lastWins[0].name === "Sam");
ok("Kate is still waiting, so the win card is NOT offered yet",
   !findBtn("finish") && !findBtn("keepplaying"), $("claimQueue").innerHTML.slice(0, 120));
ok("and the console says who is already confirmed",
   $("claimQueue").innerHTML.indexOf("Already confirmed: <b>Sam</b>") >= 0);
click("confirm", 0);
ok("now both are in", G.lastWins.length === 2);
MSGS = [];
click("finish");
var t3 = lastOf("winner");
ok("the announcement still leads with whoever CALLED first", t3 && t3.name === "Kate",
   t3 && t3.name);
ok("and winners[] is in call order", t3 && t3.winners.map(function(x){ return x.name; }).join(",") === "Kate,Sam",
   t3 && JSON.stringify(t3.winners));

print("== a tie can keep playing too ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 }, p2: { name:"Sam", card:CARD_B, no:87 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });
onMsg({ t:"claim", pid:"p2", cardNo:87 });
var tickA = G.players.p1.cards, tickB = G.players.p2.cards;
click("confirmall");
syncWinCardControls();
var drawBefore2 = G.draw.join(",");
MSGS = [];
click("keepplaying");
var kw2 = lastOf("winner");
ok("both are announced and the game carries on", kw2 && kw2.shared === true && kw2.cont === true &&
   kw2.winners.length === 2);
ok("the room moves to the next pattern", G.pattern === "two" && kw2.next === "two");
ok("the numbers are kept", G.draw.join(",") === drawBefore2 &&
   (lastOf("state")||{}).called.join(",") === drawBefore2);
ok("both players keep their tickets", G.players.p1.cards === tickA && G.players.p2.cards === tickB);
ok("nobody is re-dealt", dealt === 0 && pushedCards === 0);

/* ================= 4. THE EDGES THAT COST SOMETHING ================= */
print("");
print("== the win card cannot be reached while anyone is still waiting ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 }, p2: { name:"Sam", card:CARD_B, no:87 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });
onMsg({ t:"claim", pid:"p2", cardNo:87 });
click("confirm", 0);
ok("one confirmed, one queued: no Finish game button exists to tap", !findBtn("finish"));
ok("and no Keep playing either", !findBtn("keepplaying"));
ok("the queued player still has a Confirm winner button", !!findBtn("confirm", 0));
/* finishGame() itself has no claims guard. What keeps a host off it is that the win card is
   not RENDERED while anyone is queued, which is what the three checks above assert. If it is
   reached any other way, the player still waiting must not be swallowed with the game. */
MSGS = [];
finishGame();
ok("the player still waiting is still in the queue afterwards, by name",
   G.claims.length === 1 && G.claims[0].name === "Sam",
   G.claims.length + " claim(s) left: " + G.claims.map(function(c){ return c.name; }).join(","));
ok("and their ticket is still the one they claimed on", G.claims[0] && G.claims[0].cardNo === 87,
   G.claims[0] && String(G.claims[0].cardNo));

print("== nothing to announce means nothing is sent ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
MSGS = [];
finishGame();
ok("Finish game with no confirmed winner sends nothing", MSGS.length === 0 && G.won === false);
keepPlaying();
ok("Keep playing with no confirmed winner sends nothing", MSGS.length === 0 && G.pattern === "one");

print("== a player who has already won cannot win the same stage twice ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });
click("confirm", 0);
MSGS = [];
onMsg({ t:"claim", pid:"p1", cardNo:332 });
ok("a second shout from a confirmed winner is not queued again", G.claims.length === 0,
   String(G.claims.length));
ok("and the win card is still the only thing on screen", !!findBtn("finish"));

print("== the listener still works after the card has been re-rendered many times ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });
for (var r = 0; r < 5; r++) renderClaimQueue();
ok("Confirm still works after five re-renders", click("confirm", 0) && G.lastWins.length === 1);
for (var r2 = 0; r2 < 5; r2++) renderClaimQueue();
syncWinCardControls();
MSGS = [];
ok("Keep playing still works after five more", click("keepplaying") && !!lastOf("winner"));
ok("and it is still one listener on the queue, not one per render",
   $("claimQueue")._on.click.length === 1, String($("claimQueue")._on.click.length));

/* ================= ENDING THE NIGHT OVER A WINNER WHO WAS NEVER ANNOUNCED =================

   The two ways out of the win state sit next to each other on the tablet: "Finish game" on the
   claim card, and "End game / Back to ads" on the console. A host at the loudest moment of the
   night taps the wrong one, and before 12 Sep 2026 that ended the night with the winner message
   never sent. The wall went to ads. The winner's phone stayed on "the host is checking your
   ticket" - which is the screen they were told to show to claim the prize.

   So the order of the messages is the assertion, not just their presence: winner BEFORE idle.
   A console that sends the winner after the TV has already gone back to the advertising has
   announced it to nobody. */
print("");
print("== ending the night does not lose a confirmed winner ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });
click("confirm", 0);
ok("the winner is confirmed and nothing has been announced yet",
   G.lastWins.length === 1 && G.won === false, "won=" + G.won);
MSGS = [];
endGame();
var kinds = MSGS.map(function(m){ return m.t; });
ok("End game announces the win instead of dropping it", !!lastOf("winner"), kinds.join(",") || "nothing sent");
ok("and the winner goes out BEFORE the TV is sent back to ads",
   kinds.indexOf("winner") >= 0 && kinds.indexOf("idle") >= 0 &&
   kinds.indexOf("winner") < kinds.indexOf("idle"), kinds.join(","));
ok("the winner message still names who won and on which ticket",
   (lastOf("winner")||{}).names === "Kate" || ((lastOf("winner")||{}).winners||[]).length === 1,
   JSON.stringify(lastOf("winner")));
ok("the night still ends: the TV is back on the ads", !!lastOf("idle"));
ok("and the game really did close, not throw on the way",
   guardsCleared > 0 && reports > 0 && G.status === "setup" && G.sessionId === null,
   "guards=" + guardsCleared + " reports=" + reports + " status=" + G.status);

print("== ending the night with nothing confirmed announces nothing ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });   // shouted, never confirmed
MSGS = [];
endGame(); laterTap();   // twice: since 21 Sep 2026 the first tap stops to say somebody is waiting on a check
ok("an unconfirmed shout is not turned into a winner by ending the night", !lastOf("winner"),
   MSGS.map(function(m){ return m.t; }).join(","));
ok("the TV still goes back to the ads", !!lastOf("idle"));

print("== a win already announced is not announced twice ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });
click("confirm", 0);
finishGame();                      // the host used the right button
ok("finishGame announced it", G.won === true);
MSGS = [];
endGame();
ok("End game afterwards does not send a second winner message", sent("winner").length === 0,
   MSGS.map(function(m){ return m.t; }).join(","));
ok("and it still ends the night", !!lastOf("idle"));

/* ================= SHE SHOUTED, AND THE HOST PRESSED END ================= */
print("");
print("== a BINGO has been called, nobody has checked it, and the host taps End game ==");
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 });
MSGS = []; toasts = [];
endGame();
ok("the first tap does NOT end the night", !lastOf("idle") && G.claims.length === 1, MSGS.map(function(m){return m.t;}).join(","));
ok("and the host is told WHO is waiting on a check", toasts.length === 1 && /Kate/.test(toasts[0]) && /not been checked/.test(toasts[0]), toasts.join(" / "));
endGame();
ok("the second tap of a double tap does not end it either", !lastOf("idle") && G.claims.length === 1, MSGS.map(function(m){return m.t;}).join(","));
laterTap();
ok("a second tap means it: the night ends", !!lastOf("idle"), MSGS.map(function(m){return m.t;}).join(","));
var dropped = sent("claim_dropped");
ok("and her phone is TOLD the claim was never checked, by name", dropped.length === 1 && dropped[0].pid === "p1", dropped);
ok("before the wall goes back to the ads, not after", MSGS.map(function(m){return m.t;}).indexOf("claim_dropped") < MSGS.map(function(m){return m.t;}).indexOf("idle"), MSGS.map(function(m){return m.t;}).join(","));

room({ p1: { name:"Kate", card:CARD_A, no:332 } });
MSGS = []; toasts = [];
endGame();
ok("with nobody waiting, End game ends on the first tap as it always has", !!lastOf("idle") && toasts.length === 0, toasts.join(" / "));

/* ONE TAP, ONE CLAIM: in a tie the next claimant's buttons are drawn where the finger already is,
   so for a moment after a resolve they are drawn disabled (audit, 30 Sep 2026). */
room({ p1: { name:"Kate", card:CARD_A, no:332 }, p2: { name:"Bo", card:CARD_A, no:333 } });
onMsg({ t:"claim", pid:"p1", cardNo:332 }); onMsg({ t:"claim", pid:"p2", cardNo:333 });
G._resolveAt = 0; renderClaimQueue();
ok("two claims in a tie: both are live before anything is tapped", !/data-act="confirm" data-i="0" disabled/.test($("claimQueue").innerHTML));
click("reject", 0);
var heldHtml = $("claimQueue").innerHTML;
ok("straight after a resolve, the next claimant's Confirm and Not this one are drawn disabled",
   G.claims.length === 1 && /data-act="confirm" data-i="0" disabled/.test(heldHtml) && /data-act="reject" data-i="0" disabled/.test(heldHtml), heldHtml.slice(0, 200));
var wake = TIMERS.filter(function(t){ return t.ms > 600 && t.ms < 800; }).pop();
if (wake) wake.f();
ok("and a moment later they are live again", !!wake && !/data-act="confirm" data-i="0" disabled/.test($("claimQueue").innerHTML));
G.claims = []; G._resolveAt = 0;

/* The next lobby must not open on the last game's balls (played at Test Alpha, 30 Sep 2026). */
room({ p1: { name:"Kate", card:CARD_A, no:332 } });
G.draw = [11, 30, 81]; G.idx = 2; G.called = { 11:true, 30:true, 81:true };
endGame();
ok("End game clears the called board, so the next lobby does not show old balls as called",
   G.idx === -1 && G.draw.length === 0 && Object.keys(G.called).length === 0, "idx=" + G.idx + " called=" + Object.keys(G.called).join(","));

/* ================= SHE PAID FOR SIX TICKETS, LEFT BY MISTAKE, AND CAME BACK ================= */
print("");
print("== a paid night: leaving does not throw away what was bought ==");
if (typeof renderJoinCounts === "undefined") { renderJoinCounts = function(){}; }   // the join branch repaints a counter this suite never needed before
if (typeof sendPlayers === "undefined") { sendPlayers = function(){}; }
room({ p1: { name:"Ann", card:CARD_A, no:332 } });
G.paidMode = "card"; G.paidLeft = {};
G.players.p1.paid = 6;
var annsCards = G.players.p1.cards;
onMsg({ t:"leave", pid:"p1" });
G.status = "lobby";   // between games, so the join below is about who she IS, not about dealing (dealing has its own suite)
ok("she leaves the room and stops counting as a head", !G.players.p1 && G.order.indexOf("p1") === -1);
onMsg({ t:"join", pid:"p1", name:"Ann" });
ok("she comes back on the same phone and still has the 6 she paid for", G.players.p1 && G.players.p1.paid === 6, G.players.p1 && G.players.p1.paid);
ok("and the very tickets she was marking, not fresh ones", G.players.p1 && G.players.p1.cards === annsCards);
ok("the purchase is handed back once, not kept lying around", !G.paidLeft.p1);
onMsg({ t:"leave", pid:"p1" }); onMsg({ t:"join", pid:"p2", name:"Somebody else" });
ok("a DIFFERENT phone joining does not inherit her tickets", G.players.p2 && G.players.p2.paid === 0, G.players.p2 && G.players.p2.paid);

room({ p1: { name:"Ann", card:CARD_A, no:332 } });
G.paidMode = ""; G.paidLeft = {};
onMsg({ t:"leave", pid:"p1" });
ok("on a FREE night nothing is kept: she just rejoins and is dealt in like anybody", !G.paidLeft.p1);
G.paidMode = "";

/* ================= SIX TICKETS, ONE SALE AT A TIME, ARE STILL ONE BOOK ================= */
print("");
print("== paid tickets bought one at a time cover the numbers like a book ==");
/* The host taps + once per sale. A top-up used to start a brand new strip and take its second
   ticket, so six such sales were six tickets from six books: 24 numbers on two of them, 35 on
   none (audit, 20 Sep 2026). Lifted here: the real makeStrip, nextCardNo, dealFor and
   topUpFor out of the shipped console. */
var DEAL = ["cryptoInt", "clampCards", "nextCardNo", "ticketsFor", "ticketFrom", "dealFor", "topUpFor"];
var COL_TOTAL = [9,10,10,10,10,10,10,10,11];   // the 90-ball column sizes the console declares beside stripCounts
if (typeof crypto === "undefined") { crypto = { getRandomValues: function(a){ for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 4294967296); return a; } }; }
var dealMissing = [];
DEAL.forEach(function(n){ if (!grab(n)) dealMissing.push(n); });
eval(DEAL.map(function(n){ return grab(n) || ""; }).join("\n"));   // at top level, so the declarations land in scope
ok("the dealing functions are still in the console under their names", dealMissing.length === 0, dealMissing.join(", "));
if (!dealMissing.length) {
  var PAID_MAX_TICKETS = 24;
  function coverage(cards){ var seen = {}, twice = 0; cards.forEach(function(c){ var on = {}; c.card.forEach(function(row){ row.forEach(function(n){ if (n) on[n] = 1; }); }); Object.keys(on).forEach(function(n){ if (seen[n]) twice++; seen[n] = 1; }); }); return { none: 90 - Object.keys(seen).length, twice: twice }; }
  G.paidMode = "card"; G.cardNo = 1;
  var ann = { paid: 6, cards: [] }; dealFor(ann);
  var a = coverage(ann.cards);
  ok("bought in one go: a proper strip, every number once", ann.cards.length === 6 && a.none === 0 && a.twice === 0, JSON.stringify(a));
  var bob = { paid: 1, cards: [] }; dealFor(bob);
  for (var tk = 2; tk <= 6; tk++) { bob.paid = tk; topUpFor(bob); }
  var b = coverage(bob.cards);
  ok("bought one at a time: the SAME book continued, every number once", bob.cards.length === 6 && b.none === 0 && b.twice === 0, JSON.stringify(b));
  bob.paid = 9; topUpFor(bob);
  var b2 = coverage(bob.cards.slice(6));
  ok("a seventh ticket starts a second book, which is what holding two books is", bob.cards.length === 9 && b2.twice === 0, JSON.stringify(b2));
  bob.paid = 4; topUpFor(bob); bob.paid = 6; topUpFor(bob);
  var b3 = coverage(bob.cards);
  ok("dropping back and buying again stays inside the first book", bob.cards.length === 6 && b3.none === 0 && b3.twice === 0, JSON.stringify(b3));
  G.paidMode = "";
}

print("");
if (bad) { print(bad + " OF " + (pass + bad) + " CHECKS FAILED"); throw new Error(bad + " failed"); }
print("ALL " + pass + " CHECKS PASSED");
